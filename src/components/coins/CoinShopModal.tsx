import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Crown,
  Flame,
  Lock,
  Palette,
  ReceiptText,
  RefreshCw,
  RotateCw,
  Share2,
  Shield,
  Sparkles,
  Store,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import type {
  CoinCosmeticId,
  CoinWalletState,
  PawnColorCosmeticId,
  StreakRescueEligibility,
} from '@/src/types/coins';
import type { PawnId, PlayerProfile } from '@/src/types/game';
import {
  canUsePawnColorCustomization,
  canUsePremiumAccessories,
  type PremiumFeatureKey,
  type UserPlanTier,
} from '@/src/types/plan';
import {
  ALL_PAWNS,
  getPawnDefinition,
  isPremiumPawnId,
} from '@/src/config/gameConfig';
import {
  COIN_COSMETIC_CATALOG,
  COIN_REWARDS_CONFIG,
  COIN_SHOP_CONFIG,
  FRIEND_REFERRAL_MAX_FRIENDS,
  FRIEND_REFERRAL_MAX_TOTAL_COINS,
  FRIEND_REFERRAL_MILESTONE_COINS,
  getClaimedFriendReferralCoins,
  getClaimedFriendReferralMilestones,
  getClassicMascotAccessoryCatalog,
  getEquippedAccessoryForPlan,
  getEquippedPawnColorVariants,
  getMundoBruxoAccessoryCatalog,
  getPawnColorCatalog,
  PAWN_DEFAULT_COLOR_METADATA,
} from '@/src/engine/coinEconomy';
import { formatDateKeyPtBr } from '@/src/engine/readingStreak';
import {
  CoinIcon,
  CollectorAccessoryBadge,
  CollectorFrameWrapper,
  PawnFramePedestal,
  resolveAccessoryPreviewMascot,
} from '@/src/components/coins/CoinCollectorVisuals';
import {
  BoardPawnStandee,
  MascotStickerSilhouette,
} from '@/src/components/CharacterMascots';

type ShopTab = 'rewards' | 'colors' | 'cosmetics' | 'history';

interface CoinShopModalProps {
  open: boolean;
  mode?: 'modal' | 'page';
  onClose: () => void;
  wallet: CoinWalletState;
  profile: PlayerProfile;
  planTier?: UserPlanTier;
  todayKey: string;
  currentStreak: number;
  isReadingLocked: boolean;
  rescueEligibility: StreakRescueEligibility;
  onBuyRouletteReroll: () => void;
  onBuyStreakFreeze: () => void;
  onBuyNextSessionBoost: () => void;
  onBuyStreakRescue24h: () => void;
  onBuyCosmetic: (id: CoinCosmeticId) => void;
  onToggleEquipCosmetic: (id: CoinCosmeticId) => void;
  onResetPawnColor?: (pawnId: PawnId) => void;
  onRequestPremium?: (feature: PremiumFeatureKey, contextLabel?: string) => void;
  /** Semi-automatic friend referral props (strictly on-demand, optional for backwards compatibility) */
  isCloudAuthenticated?: boolean;
  ownReferralCode?: string | null;
  initialReferralCode?: string | null;
  referralCheckBusy?: boolean;
  referralLinkBusy?: boolean;
  referralStatusSummary?: {
    qualifiedCount: number;
    pendingCount: number;
    checkedAtIso: string;
  } | null;
  ownReferralLink?: {
    referralCode: string;
    status: 'linked' | 'qualified';
  } | null;
  onCheckReferrals?: () => void | Promise<void>;
  onRegisterReferralCode?: (
    code: string
  ) => Promise<{ ok: boolean; message: string }>;
  onCopyReferralCode?: () => void;
  onShareReferralCode?: () => void;
  onSignInGoogleForReferrals?: () => void;
}

/**
 * Tactile scalloped awning trim evoking a cozy neighborhood editorial bookshop.
 * Lightweight inline SVG (zero extra assets, crisp at any DPR).
 */
const StorefrontAwningTrim: React.FC = () => (
  <div
    aria-hidden="true"
    className="w-full h-3 sm:h-3.5 bg-[#1A4D38] border-b-2 border-[#231B15] overflow-hidden shrink-0"
  >
    <svg
      viewBox="0 0 480 14"
      preserveAspectRatio="none"
      className="w-full h-full block"
    >
      {Array.from({ length: 16 }).map((_, idx) => {
        const x = idx * 30;
        const isCream = idx % 2 === 1;
        return (
          <path
            key={idx}
            d={`M${x} 0 H${x + 30} V8 Q${x + 15} 14 ${x} 8 Z`}
            fill={isCream ? '#FAF5E8' : '#1A4D38'}
            stroke="#231B15"
            strokeWidth="1.2"
          />
        );
      })}
      <line
        x1="0"
        y1="1.2"
        x2="480"
        y2="1.2"
        stroke="#F5CE52"
        strokeWidth="1.5"
        opacity="0.7"
      />
    </svg>
  </div>
);

export const CoinShopModal: React.FC<CoinShopModalProps> = ({
  open,
  mode = 'modal',
  onClose,
  wallet,
  profile,
  planTier = 'free',
  todayKey,
  currentStreak,
  isReadingLocked,
  rescueEligibility,
  onBuyRouletteReroll,
  onBuyStreakFreeze,
  onBuyNextSessionBoost,
  onBuyStreakRescue24h,
  onBuyCosmetic,
  onToggleEquipCosmetic,
  onResetPawnColor,
  onRequestPremium,
  isCloudAuthenticated = false,
  ownReferralCode = null,
  initialReferralCode = null,
  referralCheckBusy = false,
  referralLinkBusy = false,
  referralStatusSummary = null,
  ownReferralLink = null,
  onCheckReferrals,
  onRegisterReferralCode,
  onCopyReferralCode,
  onShareReferralCode,
  onSignInGoogleForReferrals,
}) => {
  const [activeTab, setActiveTab] = useState<ShopTab>('rewards');
  const [selectedColorPawnId, setSelectedColorPawnId] = useState<PawnId>(
    profile.pawnId
  );
  const [selectedAccessoryPawnId, setSelectedAccessoryPawnId] =
    useState<PawnId>(profile.pawnId);
  const [previewColorVariantId, setPreviewColorVariantId] =
    useState<PawnColorCosmeticId | 'default' | null>(null);
  const [previewAccessoryId, setPreviewAccessoryId] =
    useState<CoinCosmeticId | null>(null);
  const [referralCodeInput, setReferralCodeInput] = useState<string>(
    initialReferralCode ?? ''
  );
  const [referralFeedback, setReferralFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [expandedCosmeticSections, setExpandedCosmeticSections] = useState<{
    mundoBruxo: boolean;
    classicAccessories: boolean;
    frames: boolean;
  }>({
    mundoBruxo: false,
    classicAccessories: false,
    frames: false,
  });

  useEffect(() => {
    if (initialReferralCode && !referralCodeInput) {
      setReferralCodeInput(initialReferralCode);
    }
  }, [initialReferralCode, referralCodeInput]);

  const toggleCosmeticSection = (
    sectionKey: 'mundoBruxo' | 'classicAccessories' | 'frames'
  ) => {
    setExpandedCosmeticSections((prev) => ({
      ...prev,
      [sectionKey]: !prev[sectionKey],
    }));
  };

  const vitrineRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedColorPawnId(profile.pawnId);
    setSelectedAccessoryPawnId(profile.pawnId);
    setPreviewColorVariantId(null);
    setPreviewAccessoryId(null);
  }, [open, profile.pawnId]);

  useEffect(() => {
    if (!open) return;
    vitrineRef.current?.scrollTo({ top: 0 });
  }, [open, activeTab]);

  useEffect(() => {
    if (!open || mode === 'page') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, mode, onClose]);

  if (!open) return null;

  const canAfford = (cost: number) => wallet.balance >= cost;
  const freezeAtMax = wallet.freezeStock >= COIN_SHOP_CONFIG.streakFreezeMaxStock;
  const boostUsedToday = wallet.lastBoostDateKey === todayKey;
  const boostDisabled =
    wallet.activeNextSessionBoost ||
    boostUsedToday ||
    !canAfford(COIN_SHOP_CONFIG.nextSessionBoostCost);

  const rerollDisabled =
    isReadingLocked || !canAfford(COIN_SHOP_CONFIG.rouletteRerollCost);

  const rescueTargetDateLabel = rescueEligibility.targetDateKey
    ? formatDateKeyPtBr(rescueEligibility.targetDateKey)
    : null;
  const showRescuePreview =
    Boolean(rescueEligibility.targetDateKey) &&
    (rescueEligibility.reason === 'eligible' ||
      rescueEligibility.reason === 'insufficient_coins');

  const rescueStatusLabel =
    rescueEligibility.reason === 'eligible'
      ? `Resgata ${rescueTargetDateLabel ?? 'ontem'} e restaura sua ofensiva para ${
          rescueEligibility.restoredStreakPreview
        } ${rescueEligibility.restoredStreakPreview === 1 ? 'dia' : 'dias'}`
      : rescueEligibility.reason === 'already_active'
      ? 'Sua ofensiva está protegida hoje'
      : rescueEligibility.reason === 'cooldown_30d'
      ? `Já usado neste ciclo · disponível em ${rescueEligibility.cooldownDaysRemaining} dia(s)`
      : rescueEligibility.reason === 'insufficient_coins'
      ? `Quebra recente em ${rescueTargetDateLabel ?? 'ontem'} · faltam ${
          COIN_SHOP_CONFIG.streakRescue24hCost - wallet.balance
        } moedas`
      : 'Disponível apenas se a ofensiva quebrar nas últimas 24h';

  const accessories = COIN_COSMETIC_CATALOG.filter(
    (item) => item.kind === 'accessory'
  );
  const classicAccessories = getClassicMascotAccessoryCatalog();
  const mundoBruxoAccessories = getMundoBruxoAccessoryCatalog();
  const frames = COIN_COSMETIC_CATALOG.filter((item) => item.kind === 'frame');
  const allColorItems = COIN_COSMETIC_CATALOG.filter(
    (item) => item.kind === 'pawn_color'
  );
  const ownedColorsCount = allColorItems.filter((item) =>
    wallet.ownedCosmeticIds.includes(item.id)
  ).length;
  const ownedAccessoriesFramesCount = [...accessories, ...frames].filter((item) =>
    wallet.ownedCosmeticIds.includes(item.id)
  ).length;

  const canCustomizeColors = canUsePawnColorCustomization(planTier);
  const canUseMundoBruxo = canUsePremiumAccessories(planTier);
  const effectiveEquippedAccessoryId = getEquippedAccessoryForPlan(
    wallet,
    planTier
  );

  const selectedPawnDef = getPawnDefinition(selectedColorPawnId);
  const defaultColorMeta = PAWN_DEFAULT_COLOR_METADATA[selectedColorPawnId];
  const pawnColorOptions = getPawnColorCatalog(selectedColorPawnId);
  const equippedForSelectedPawn = getEquippedPawnColorVariants(
    wallet,
    selectedColorPawnId,
    planTier
  );
  const isDefaultColorEquipped = equippedForSelectedPawn.length === 0;

  // Build live preview variant list (combining independent slots on Premium mascots)
  const previewVariants: PawnColorCosmeticId[] = (() => {
    if (previewColorVariantId === 'default') return [];
    if (!previewColorVariantId) return equippedForSelectedPawn;
    const previewDef = pawnColorOptions.find(
      (item) => item.id === previewColorVariantId
    );
    if (!previewDef) return equippedForSelectedPawn;
    const slot = previewDef.colorSlot ?? 'primary_color';
    const others = equippedForSelectedPawn.filter((id) => {
      const def = pawnColorOptions.find((item) => item.id === id);
      return (def?.colorSlot ?? 'primary_color') !== slot;
    });
    return [...others, previewColorVariantId];
  })();

  const isSelectedPawnPremiumLocked =
    isPremiumPawnId(selectedColorPawnId) && planTier !== 'premium';

  const accessoryPreview = resolveAccessoryPreviewMascot({
    activePawnId: profile.pawnId,
    selectedPreviewPawnId: selectedAccessoryPawnId,
    planTier,
  });
  const accessoryPreviewPawnDef = getPawnDefinition(
    accessoryPreview.previewPawnId
  );
  const equippedColorsForAccessoryPawn = getEquippedPawnColorVariants(
    wallet,
    accessoryPreview.previewPawnId,
    planTier
  );

  const navItems: ReadonlyArray<{
    id: ShopTab;
    label: string;
    shortLabel: string;
    badge?: string;
    Icon: React.FC<{ className?: string; 'aria-hidden'?: boolean }>;
  }> = [
    {
      id: 'rewards',
      label: 'Recompensas',
      shortLabel: 'Recompensas',
      Icon: Store,
    },
    {
      id: 'colors',
      label: 'Cores',
      shortLabel: 'Cores',
      badge: canCustomizeColors
        ? `${ownedColorsCount}/${allColorItems.length}`
        : undefined,
      Icon: Palette,
    },
    {
      id: 'cosmetics',
      label: 'Acessórios',
      shortLabel: 'Acessórios',
      badge: `${ownedAccessoriesFramesCount}/${accessories.length + frames.length}`,
      Icon: Sparkles,
    },
    {
      id: 'history',
      label: 'Extrato',
      shortLabel: 'Extrato',
      badge: wallet.ledger.length > 0 ? String(wallet.ledger.length) : undefined,
      Icon: ReceiptText,
    },
  ];

  const getEditorialCardShell = (state: 'available' | 'owned' | 'equipped') => {
    if (state === 'equipped') {
      return 'border-[#1A4D38] bg-[#FAF5E8] shadow-[0_3px_0_#1A4D38] ring-2 ring-[#1A4D38]/20';
    }
    if (state === 'owned') {
      return 'border-[#231B15] bg-[#F7F1E2] shadow-[0_3px_0_#231B15]';
    }
    return 'border-[#231B15]/85 bg-[#FAF5E8] shadow-[0_3px_0_#231B15] hover:-translate-y-0.5';
  };

  const isPageMode = mode === 'page';

  const storefrontContent = (
    <div
      data-testid="coin-shop-shell"
      className={
        isPageMode
          ? 'collectible-card rounded-2xl w-full max-h-[calc(100dvh-9.75rem)] sm:max-h-[calc(100dvh-10.25rem)] lg:max-h-[calc(100dvh-2.75rem)] min-h-0 flex flex-col overflow-hidden bg-[#FAF5E8] border-2 border-[#231B15] shadow-[0_6px_0_#231B15]'
          : 'collectible-card rounded-2xl max-w-5xl w-full max-h-[90dvh] min-h-0 flex flex-col overflow-hidden bg-[#FAF5E8] border-2 border-[#231B15] shadow-[0_8px_0_#231B15]'
      }
    >
      {/* 1. Cozy Bookshop Awning + Compact Integrated Fascia Header */}
      <header className="shrink-0 bg-[#1A4D38] text-[#FAF5E8] border-b-2 border-[#231B15]">
        <StorefrontAwningTrim />

        <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              aria-hidden="true"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] shadow-[0_2px_0_#231B15] flex items-center justify-center shrink-0"
            >
              <Store className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </div>
            <div className="min-w-0">
              <p className="hidden sm:block text-[10.5px] font-bold tracking-wide text-[#F5CE52] leading-none">
                Lojinha Editorial · Vitrine do Leitor
              </p>
              <h2
                id="coin-shop-modal-title"
                className="font-display text-base sm:text-xl font-bold leading-tight sm:mt-0.5 truncate"
              >
                Cofre e Loja de Moedas
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              data-testid="coin-shop-balance"
              className="px-2.5 sm:px-3 py-1.5 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] shadow-[0_2px_0_#231B15] inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold tabular-nums"
            >
              <CoinIcon className="w-4 h-4 shrink-0" />
              <span>{wallet.balance}</span>
              <span className="text-[11px] sm:text-xs font-bold">moedas</span>
            </div>

            {!isPageMode && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar loja de moedas"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border-2 border-[#FAF5E8]/35 bg-[#FAF5E8]/10 hover:bg-[#FAF5E8]/20 text-[#FAF5E8] flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52]"
              >
                <X className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* 2. Compact Single-Row Horizontal Storefront Tab Bar (zero 2x2 bulk, zero horizontal scroll) */}
      <div
        data-testid="coin-shop-sidebar"
        className="shrink-0 bg-[#F2EBD9] border-b-2 border-[#231B15] px-2.5 sm:px-5 py-2"
      >
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
          <nav
            role="tablist"
            aria-label="Seções da loja de moedas"
            data-testid="coin-shop-nav"
            className="grid grid-cols-4 gap-1 sm:gap-2 flex-1 max-w-2xl"
          >
            {navItems.map(({ id, label, shortLabel, badge, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`coin-shop-nav-${id}`}
                  onClick={() => setActiveTab(id)}
                  className={`px-1 sm:px-3 py-1.5 sm:py-2 min-h-[42px] sm:min-h-[40px] rounded-xl border-2 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] ${
                    active
                      ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#231B15] shadow-[0_2px_0_#231B15]'
                      : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15]/20 hover:border-[#231B15]/65'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                      active ? 'text-[#F5CE52]' : 'text-[#1A4D38]'
                    }`}
                    aria-hidden={true}
                  />
                  <span className="text-[10px] sm:text-xs font-bold leading-none whitespace-nowrap">
                    <span className="sm:hidden">{shortLabel}</span>
                    <span className="hidden sm:inline">{label}</span>
                  </span>
                  {badge && (
                    <span
                      className={`hidden lg:inline-flex items-center px-1.5 py-0.5 rounded-md font-mono text-[10px] font-bold leading-none tabular-nums ${
                        active
                          ? 'bg-[#FAF5E8]/15 text-[#F5CE52]'
                          : 'bg-[#F2EBD9] text-[#5C4C40]'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Compact Desktop Stock & Status Strip (inline, zero extra vertical space) */}
          <div className="hidden md:flex items-center gap-2 text-[11px] font-semibold text-[#5C4C40] tabular-nums shrink-0 pl-2">
            <span>
              Congelamentos:{' '}
              <strong className="text-[#231B15]">
                {wallet.freezeStock}/{COIN_SHOP_CONFIG.streakFreezeMaxStock}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            {wallet.activeNextSessionBoost ? (
              <strong className="text-[#1A4D38]">Impulso +1 pronto</strong>
            ) : (
              <span>Impulso livre</span>
            )}
          </div>
        </div>
      </div>

      {/* 3. Main Storefront Vitrine Shelves — Single clean vertical scroll region */}
      <main
        ref={vitrineRef}
        data-testid="coin-shop-vitrine"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3 sm:p-5 pb-6 bg-[#FAF5E8] space-y-4"
      >
        {activeTab === 'rewards' && (
          <div className="space-y-3.5 sm:space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 pb-2.5 border-b border-[#231B15]/15">
              <div className="flex items-baseline gap-2 min-w-0">
                <h3 className="font-display text-lg sm:text-xl font-bold text-[#231B15]">
                  Recompensas &amp; Proteções
                </h3>
                <span className="hidden sm:inline text-xs text-[#5C4C40]">
                  · Prateleira do hábito diário
                </span>
              </div>
              <p className="text-[11px] font-medium text-[#5C4C40] tabular-nums md:hidden">
                Congelamentos: <strong className="text-[#231B15]">{wallet.freezeStock}/{COIN_SHOP_CONFIG.streakFreezeMaxStock}</strong>
                {' · '}
                {wallet.activeNextSessionBoost ? (
                  <strong className="text-[#1A4D38]">Impulso +1 pronto</strong>
                ) : (
                  <span>Impulso livre</span>
                )}
              </p>
              <p className="hidden md:block text-xs text-[#5C4C40]">
                Leitura Livre segue sempre aberta e gratuita, sem pedágio de moedas.
              </p>
            </div>

            {/* 2-column compact storefront shelves on mobile, 4-column display on desktop */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
              {/* 1. Re-rolar a Roleta */}
              <article className="rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_3px_0_#231B15] overflow-hidden flex flex-col justify-between transition-transform hover:-translate-y-0.5">
                <div className="px-2.5 pt-2 pb-2.5 bg-[#F2EBD9] border-b border-[#231B15]/15 flex flex-col items-center">
                  <div className="w-full flex items-center justify-between gap-1 text-[10px] font-bold text-[#5C4C40] tabular-nums">
                    <span className="truncate">Sem limite</span>
                    <span className="px-1.5 py-0.5 rounded-md border border-[#231B15] bg-[#F5CE52] text-[#231B15] font-mono text-[10.5px] font-extrabold inline-flex items-center gap-0.5 shrink-0">
                      <CoinIcon className="w-3 h-3 shrink-0" />
                      <span>{COIN_SHOP_CONFIG.rouletteRerollCost}</span>
                    </span>
                  </div>
                  <div className="mt-2 w-11 h-11 sm:w-12 sm:h-12 rounded-2xl border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] shadow-[0_2px_0_#231B15] flex items-center justify-center">
                    <RotateCw className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
                  </div>
                </div>

                <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1">
                    <h4 className="font-display text-[13px] sm:text-sm font-bold text-[#231B15] leading-snug">
                      Re-rolar a Roleta
                    </h4>
                    <p className="text-[11px] text-[#5C4C40] leading-snug">
                      Sorteia uma nova missão na hora para variar a leitura do dia.
                    </p>
                  </div>

                  <button
                    type="button"
                    data-testid="coin-buy-roulette-reroll"
                    disabled={rerollDisabled}
                    onClick={onBuyRouletteReroll}
                    className="w-full board-button bg-[#1A4D38] text-[#FAF5E8] px-2 sm:px-3 py-2 min-h-[40px] rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed tabular-nums"
                  >
                    <CoinIcon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      Re-rolar ({COIN_SHOP_CONFIG.rouletteRerollCost})
                    </span>
                  </button>
                </div>
              </article>

              {/* 2. Congelamento de 1 dia de ofensiva */}
              <article className="rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_3px_0_#231B15] overflow-hidden flex flex-col justify-between transition-transform hover:-translate-y-0.5">
                <div className="px-2.5 pt-2 pb-2.5 bg-[#F2EBD9] border-b border-[#231B15]/15 flex flex-col items-center">
                  <div className="w-full flex items-center justify-between gap-1 text-[10px] font-bold text-[#5C4C40] tabular-nums">
                    <span className="truncate">
                      Estoque {wallet.freezeStock}/{COIN_SHOP_CONFIG.streakFreezeMaxStock}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md border border-[#231B15] bg-[#F5CE52] text-[#231B15] font-mono text-[10.5px] font-extrabold inline-flex items-center gap-0.5 shrink-0">
                      <CoinIcon className="w-3 h-3 shrink-0" />
                      <span>{COIN_SHOP_CONFIG.streakFreezeCost}</span>
                    </span>
                  </div>
                  <div className="mt-2 w-11 h-11 sm:w-12 sm:h-12 rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] text-[#1A4D38] shadow-[0_2px_0_#231B15] flex items-center justify-center">
                    <Shield className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
                  </div>
                </div>

                <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1">
                    <h4 className="font-display text-[13px] sm:text-sm font-bold text-[#231B15] leading-snug">
                      Congelamento (1 dia)
                    </h4>
                    <p className="text-[11px] text-[#5C4C40] leading-snug">
                      Protege sua sequência automaticamente se ficar 1 dia sem leitura (10+ min).
                    </p>
                  </div>

                  <button
                    type="button"
                    data-testid="coin-buy-streak-freeze"
                    disabled={
                      freezeAtMax ||
                      !canAfford(COIN_SHOP_CONFIG.streakFreezeCost)
                    }
                    onClick={onBuyStreakFreeze}
                    className="w-full board-button bg-[#F5CE52] text-[#231B15] px-2 sm:px-3 py-2 min-h-[40px] rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed tabular-nums"
                  >
                    <CoinIcon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {freezeAtMax
                        ? `Cheio (${COIN_SHOP_CONFIG.streakFreezeMaxStock}/${COIN_SHOP_CONFIG.streakFreezeMaxStock})`
                        : `Guardar (${COIN_SHOP_CONFIG.streakFreezeCost})`}
                    </span>
                  </button>
                </div>
              </article>

              {/* 3. Impulso +1 passo na próxima sessão válida */}
              <article
                className={`rounded-2xl border-2 overflow-hidden flex flex-col justify-between transition-transform hover:-translate-y-0.5 ${
                  wallet.activeNextSessionBoost
                    ? 'border-[#1A4D38] bg-[#FAF5E8] shadow-[0_3px_0_#1A4D38] ring-2 ring-[#1A4D38]/20'
                    : 'border-[#231B15] bg-[#FAF5E8] shadow-[0_3px_0_#231B15]'
                }`}
              >
                <div
                  className={`px-2.5 pt-2 pb-2.5 border-b flex flex-col items-center ${
                    wallet.activeNextSessionBoost
                      ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#1A4D38]'
                      : 'bg-[#F2EBD9] text-[#5C4C40] border-[#231B15]/15'
                  }`}
                >
                  <div className="w-full flex items-center justify-between gap-1 text-[10px] font-bold tabular-nums">
                    <span className="truncate">
                      {wallet.activeNextSessionBoost
                        ? 'Ativo agora'
                        : boostUsedToday
                        ? 'Usado 1/1'
                        : '1 uso/dia'}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md border border-[#231B15] bg-[#F5CE52] text-[#231B15] font-mono text-[10.5px] font-extrabold inline-flex items-center gap-0.5 shrink-0">
                      <CoinIcon className="w-3 h-3 shrink-0" />
                      <span>{COIN_SHOP_CONFIG.nextSessionBoostCost}</span>
                    </span>
                  </div>
                  <div
                    className={`mt-2 w-11 h-11 sm:w-12 sm:h-12 rounded-2xl border-2 border-[#231B15] shadow-[0_2px_0_#231B15] flex items-center justify-center ${
                      wallet.activeNextSessionBoost
                        ? 'bg-[#F5CE52] text-[#231B15]'
                        : 'bg-[#1A4D38] text-[#F5CE52]'
                    }`}
                  >
                    <Zap className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
                  </div>
                </div>

                <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1">
                    <h4 className="font-display text-[13px] sm:text-sm font-bold text-[#231B15] leading-snug">
                      Impulso +1 Passo
                    </h4>
                    <p className="text-[11px] text-[#5C4C40] leading-snug">
                      Soma +1 passo extra no tabuleiro ao concluir sua próxima sessão válida.
                    </p>
                  </div>

                  <button
                    type="button"
                    data-testid="coin-buy-session-boost"
                    disabled={boostDisabled}
                    onClick={onBuyNextSessionBoost}
                    className="w-full board-button bg-[#1A4D38] text-[#FAF5E8] px-2 sm:px-3 py-2 min-h-[40px] rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed tabular-nums"
                  >
                    <CoinIcon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {wallet.activeNextSessionBoost
                        ? 'Ativo (+1 pronto)'
                        : boostUsedToday
                        ? 'Usado hoje'
                        : `Ativar (${COIN_SHOP_CONFIG.nextSessionBoostCost})`}
                    </span>
                  </button>
                </div>
              </article>

              {/* 4. Resgate Relâmpago de Ofensiva (24h) */}
              <article className="rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_3px_0_#231B15] overflow-hidden flex flex-col justify-between transition-transform hover:-translate-y-0.5">
                <div className="px-2.5 pt-2 pb-2.5 bg-[#F2EBD9] border-b border-[#231B15]/15 flex flex-col items-center">
                  <div className="w-full flex items-center justify-between gap-1 text-[10px] font-bold text-[#5C4C40] tabular-nums">
                    <span className="truncate">
                      1× / {COIN_SHOP_CONFIG.streakRescueCycleDays}d
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md border border-[#231B15] bg-[#F5CE52] text-[#231B15] font-mono text-[10.5px] font-extrabold inline-flex items-center gap-0.5 shrink-0">
                      <CoinIcon className="w-3 h-3 shrink-0" />
                      <span>{COIN_SHOP_CONFIG.streakRescue24hCost}</span>
                    </span>
                  </div>
                  <div className="mt-2 w-11 h-11 sm:w-12 sm:h-12 rounded-2xl border-2 border-[#231B15] bg-[#FAF2DA] text-[#B47608] shadow-[0_2px_0_#231B15] flex items-center justify-center">
                    <Flame className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
                  </div>
                </div>

                <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1">
                    <h4 className="font-display text-[13px] sm:text-sm font-bold text-[#231B15] leading-snug">
                      Resgate 24h
                    </h4>
                    <p className="text-[11px] text-[#5C4C40] leading-snug">
                      Recupera uma ofensiva quebrada nas últimas 24h.
                    </p>
                    {showRescuePreview && rescueTargetDateLabel && (
                      <div
                        data-testid="coin-streak-rescue-preview"
                        data-target-date-key={rescueEligibility.targetDateKey ?? ''}
                        data-restored-streak={rescueEligibility.restoredStreakPreview}
                        className="mt-1.5 rounded-lg border border-[#1A4D38]/35 bg-[#F2EBD9] px-2 py-1.5 space-y-0.5 text-[10px]"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-[#5C4C40]">Data</span>
                          <span className="font-mono font-bold text-[#231B15] tabular-nums">
                            {rescueTargetDateLabel}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-[#5C4C40]">Ofensiva</span>
                          <span className="font-bold text-[#1A4D38] tabular-nums">
                            {rescueEligibility.restoredStreakPreview}{' '}
                            {rescueEligibility.restoredStreakPreview === 1 ? 'dia' : 'dias'}
                          </span>
                        </div>
                      </div>
                    )}
                    <p className="text-[10.5px] font-semibold text-[#1A4D38] leading-snug pt-0.5">
                      {rescueStatusLabel}
                    </p>
                  </div>

                  <button
                    type="button"
                    data-testid="coin-buy-streak-rescue"
                    disabled={!rescueEligibility.eligible}
                    onClick={onBuyStreakRescue24h}
                    className="w-full board-button bg-[#F5CE52] text-[#231B15] px-2 sm:px-3 py-2 min-h-[40px] rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed tabular-nums"
                  >
                    <CoinIcon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      Resgatar ({COIN_SHOP_CONFIG.streakRescue24hCost})
                    </span>
                  </button>
                </div>
              </article>
            </div>

            {/* Semi-automatic Friend Referral Section (up to 3 active friends = 500 coins, strictly on-demand check) */}
            {(() => {
              const claimedMilestones = getClaimedFriendReferralMilestones(wallet);
              const claimedSet = new Set(claimedMilestones);
              const claimedCoins = getClaimedFriendReferralCoins(wallet);
              const allClaimed =
                claimedMilestones.length >= FRIEND_REFERRAL_MAX_FRIENDS;

              const handleSubmitReferralCode = async (
                event: React.FormEvent<HTMLFormElement>
              ) => {
                event.preventDefault();
                if (!onRegisterReferralCode) return;
                const trimmed = referralCodeInput.trim();
                if (!trimmed) {
                  setReferralFeedback({
                    ok: false,
                    message: 'Digite o código de indicação do seu amigo.',
                  });
                  return;
                }
                setReferralFeedback(null);
                const result = await onRegisterReferralCode(trimmed);
                setReferralFeedback(result);
                if (result.ok) {
                  setReferralCodeInput('');
                }
              };

              return (
                <section
                  data-testid="coin-referral-section"
                  className="rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_3px_0_#231B15] overflow-hidden"
                >
                  <div className="bg-[#1A4D38] text-[#FAF5E8] px-3.5 sm:px-4 py-2.5 border-b-2 border-[#231B15] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <UserPlus
                        className="w-4 h-4 text-[#F5CE52] shrink-0"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <h4 className="font-display text-sm sm:text-base font-bold leading-tight">
                          Indique amigos leitores
                        </h4>
                        <p className="text-[11px] text-[#FAF5E8]/85 leading-snug">
                          Até {FRIEND_REFERRAL_MAX_FRIENDS} amigos ativos = até{' '}
                          {FRIEND_REFERRAL_MAX_TOTAL_COINS} moedas (150 + 150 + 200) · zero vantagem competitiva
                        </p>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg border border-[#F5CE52]/70 bg-[#231B15] text-[#F5CE52] font-mono text-xs font-extrabold tabular-nums inline-flex items-center gap-1 shrink-0">
                      <CoinIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {claimedCoins}/{FRIEND_REFERRAL_MAX_TOTAL_COINS}
                      </span>
                    </span>
                  </div>

                  <div className="p-3.5 sm:p-4 space-y-3.5">
                    {/* 3-milestone tracker: 150 + 150 + 200 */}
                    <div className="grid grid-cols-3 gap-2">
                      {([1, 2, 3] as const).map((milestone) => {
                        const isClaimed = claimedSet.has(milestone);
                        const coins = FRIEND_REFERRAL_MILESTONE_COINS[milestone];
                        return (
                          <div
                            key={milestone}
                            data-testid={`coin-referral-milestone-${milestone}`}
                            data-claimed={isClaimed ? 'true' : 'false'}
                            className={`rounded-xl border-2 px-2.5 py-2 text-center transition-colors ${
                              isClaimed
                                ? 'border-[#1A4D38] bg-[#E8F3EC]'
                                : 'border-[#231B15]/25 bg-[#F2EBD9]'
                            }`}
                          >
                            <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#5C4C40]">
                              {milestone}º amigo
                            </p>
                            <p className="font-mono text-sm sm:text-base font-extrabold text-[#231B15] inline-flex items-center justify-center gap-1 mt-0.5 tabular-nums">
                              <CoinIcon className="w-3.5 h-3.5 shrink-0" />
                              <span>+{coins}</span>
                            </p>
                            <p
                              className={`text-[10px] font-bold mt-0.5 inline-flex items-center justify-center gap-1 ${
                                isClaimed ? 'text-[#1A4D38]' : 'text-[#5C4C40]'
                              }`}
                            >
                              {isClaimed ? (
                                <>
                                  <Check className="w-3 h-3 shrink-0" strokeWidth={3} />
                                  <span>Creditado</span>
                                </>
                              ) : (
                                <span>Pendente</span>
                              )}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {/* Own code + Explicit On-Demand Check */}
                    {isCloudAuthenticated && ownReferralCode ? (
                      <div className="rounded-xl border-2 border-[#231B15]/20 bg-[#F2EBD9] p-3 space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-[#5C4C40]">
                              Seu código de indicação
                            </p>
                            <p
                              data-testid="coin-referral-own-code"
                              className="font-mono text-base sm:text-lg font-extrabold text-[#231B15] tracking-wider"
                            >
                              {ownReferralCode}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              data-testid="coin-referral-copy-btn"
                              onClick={() => onCopyReferralCode?.()}
                              className="px-3 py-1.5 min-h-[36px] rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] hover:bg-[#F5CE52]/35 text-[#231B15] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5 shrink-0" />
                              <span>Copiar</span>
                            </button>
                            <button
                              type="button"
                              data-testid="coin-referral-share-btn"
                              onClick={() => onShareReferralCode?.()}
                              className="px-3 py-1.5 min-h-[36px] rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] hover:bg-[#F5CE52]/35 text-[#231B15] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Share2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Compartilhar</span>
                            </button>
                            <button
                              type="button"
                              data-testid="coin-referral-check-btn"
                              disabled={referralCheckBusy || !onCheckReferrals}
                              onClick={() => onCheckReferrals?.()}
                              className="board-button bg-[#F5CE52] text-[#231B15] px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  referralCheckBusy ? 'animate-spin' : ''
                                }`}
                              />
                              <span>
                                {referralCheckBusy
                                  ? 'Verificando...'
                                  : allClaimed
                                  ? 'Convites verificados'
                                  : 'Verificar convites'}
                              </span>
                            </button>
                          </div>
                        </div>

                        <p className="text-[11px] text-[#5C4C40] leading-snug">
                          O convite conta quando o amigo entra com Google, vincula seu código e conclui ao menos 1 sessão válida de 10+ min (fora do Modo Demo). A checagem só acontece quando você clica em <strong>Verificar convites</strong>.
                        </p>

                        {referralStatusSummary && (
                          <div
                            data-testid="coin-referral-check-summary"
                            className="rounded-lg border border-[#1A4D38]/30 bg-[#FAF5E8] px-2.5 py-1.5 text-[11px] text-[#231B15] flex flex-wrap items-center justify-between gap-2 tabular-nums"
                          >
                            <span>
                              <strong className="text-[#1A4D38]">
                                {referralStatusSummary.qualifiedCount} ativo
                                {referralStatusSummary.qualifiedCount === 1 ? '' : 's'} (10+ min)
                              </strong>
                              {referralStatusSummary.pendingCount > 0
                                ? ` · ${referralStatusSummary.pendingCount} aguardando 1ª leitura`
                                : ''}
                            </span>
                            <span className="text-[10px] text-[#5C4C40]">
                              Checado às{' '}
                              {new Date(
                                referralStatusSummary.checkedAtIso
                              ).toLocaleTimeString('pt-BR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-xl border-2 border-dashed border-[#231B15]/25 bg-[#F2EBD9]/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-xs font-bold text-[#231B15]">
                            Entre com Google para gerar seu código e verificar convites
                          </p>
                          <p className="text-[11px] text-[#5C4C40] leading-snug">
                            No modo local não há vínculo de indicação. Ao entrar com Google, seu código é criado automaticamente.
                          </p>
                        </div>
                        <button
                          type="button"
                          data-testid="coin-referral-check-btn"
                          onClick={() => onSignInGoogleForReferrals?.()}
                          disabled={!onSignInGoogleForReferrals}
                          className="board-button bg-[#F5CE52] text-[#231B15] px-3 py-2 min-h-[38px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <span>Entrar com Google</span>
                        </button>
                      </div>
                    )}

                    {/* Referred friend binding form */}
                    {isCloudAuthenticated && (
                      <div
                        data-testid="coin-referral-redeem-box"
                        className="rounded-xl border border-[#231B15]/20 bg-[#FAF5E8] p-3 space-y-2"
                      >
                        {ownReferralLink ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-[#231B15]">
                              Indicação vinculada:{' '}
                              <span className="font-mono">
                                {ownReferralLink.referralCode}
                              </span>
                            </span>
                            <span
                              className={`text-[11px] font-bold ${
                                ownReferralLink.status === 'qualified'
                                  ? 'text-[#1A4D38]'
                                  : 'text-[#9A6305]'
                              }`}
                            >
                              {ownReferralLink.status === 'qualified'
                                ? 'Validada (leitura de 10+ min concluída)'
                                : 'Aguardando 1ª sessão válida de 10+ min'}
                            </span>
                          </div>
                        ) : (
                          <form
                            onSubmit={handleSubmitReferralCode}
                            className="space-y-2"
                          >
                            <label
                              htmlFor="coin-referral-code-input"
                              className="block text-[11px] font-bold text-[#231B15]"
                            >
                              Veio por indicação? Vincule o código do seu amigo:
                            </label>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                id="coin-referral-code-input"
                                data-testid="coin-referral-redeem-input"
                                type="text"
                                value={referralCodeInput}
                                onChange={(e) =>
                                  setReferralCodeInput(e.target.value.toUpperCase())
                                }
                                placeholder="Ex.: LD-ABCD-1234"
                                maxLength={16}
                                className="flex-1 min-w-0 px-3 py-2 min-h-[38px] rounded-xl border-2 border-[#231B15]/35 bg-[#F2EBD9] text-xs font-mono font-bold text-[#231B15] placeholder:text-[#5C4C40]/70 focus:outline-none focus:border-[#1A4D38]"
                              />
                              <button
                                type="submit"
                                data-testid="coin-referral-redeem-btn"
                                disabled={
                                  referralLinkBusy ||
                                  !onRegisterReferralCode ||
                                  referralCodeInput.trim().length < 6
                                }
                                className="px-3.5 py-2 min-h-[38px] rounded-xl border-2 border-[#231B15] bg-[#1A4D38] hover:bg-[#143C2B] text-[#FAF5E8] text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                              >
                                {referralLinkBusy
                                  ? 'Vinculando...'
                                  : 'Vincular código'}
                              </button>
                            </div>
                          </form>
                        )}

                        {referralFeedback && (
                          <p
                            data-testid="coin-referral-feedback"
                            className={`text-[11px] font-semibold leading-snug ${
                              referralFeedback.ok
                                ? 'text-[#1A4D38]'
                                : 'text-[#B83220]'
                            }`}
                          >
                            {referralFeedback.message}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              );
            })()}
          </div>
        )}

        {activeTab === 'colors' && (
          <div className="space-y-4">
            <div className="pb-2.5 border-b border-[#231B15]/15 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="font-display text-lg sm:text-xl font-bold text-[#231B15]">
                  Cores dos Personagens
                </h3>
              </div>
              <p className="text-xs font-semibold text-[#5C4C40] tabular-nums">
                {canCustomizeColors
                  ? `${ownedColorsCount} de ${allColorItems.length} variações adquiridas`
                  : 'Recurso exclusivo Premium · prévia livre'}
              </p>
            </div>

            {!canCustomizeColors && (
              <div
                data-testid="coin-colors-premium-banner"
                className="rounded-2xl border-2 border-[#B47608] bg-[#FAF2DA] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-[0_2px_0_#9A6305]"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <Crown
                    className="w-4 h-4 text-[#9A6305] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#231B15]">
                      Variações de cor são exclusivas do plano Premium
                    </p>
                    <p className="text-[11px] text-[#5C4C40] leading-snug">
                      Pré-visualize todas as cores aqui. Para desbloquear com moedas e trocar a cor do seu mascote, ative o Premium (puramente visual, sem bônus de casas).
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="coin-colors-open-premium"
                  onClick={() => onRequestPremium?.('pawn_colors')}
                  className="board-button bg-[#F5CE52] text-[#231B15] px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Conhecer o Premium</span>
                </button>
              </div>
            )}

            {/* Character Selector Grid — Zero horizontal scrollbar */}
            <div
              role="tablist"
              aria-label="Escolher personagem para personalizar cor"
              className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 sm:gap-2"
            >
              {ALL_PAWNS.map((pawn) => {
                const active = pawn.id === selectedColorPawnId;
                const isPremiumChar = isPremiumPawnId(pawn.id);
                const equippedForPawn = getEquippedPawnColorVariants(
                  wallet,
                  pawn.id,
                  planTier
                );
                return (
                  <button
                    key={pawn.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`coin-color-pawn-tab-${pawn.id}`}
                    data-premium-edition={isPremiumChar ? 'collector' : 'standard'}
                    onClick={() => {
                      setSelectedColorPawnId(pawn.id);
                      setPreviewColorVariantId(null);
                    }}
                    className={`px-2 py-1.5 min-h-[42px] rounded-xl border-2 text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] ${
                      active
                        ? isPremiumChar
                          ? 'bg-[#231B15] text-[#F5CE52] border-[#231B15] shadow-[0_2px_0_#B47608]'
                          : 'bg-[#1A4D38] text-[#FAF5E8] border-[#231B15] shadow-[0_2px_0_#231B15]'
                        : isPremiumChar
                        ? 'bg-[#FAF2DA] text-[#231B15] border-[#B47608]/75 hover:border-[#231B15]'
                        : 'bg-[#F2EBD9] text-[#231B15] border-[#231B15]/25 hover:border-[#231B15]'
                    }`}
                  >
                    <MascotStickerSilhouette
                      pawnId={pawn.id}
                      sizeClassName="w-6 h-6"
                      filterSize="xs"
                      contourColor={active || isPremiumChar ? '#F5CE52' : '#FAF5E8'}
                      colorVariants={equippedForPawn}
                      accessoryId={null}
                    />
                    <span className="leading-none flex items-center gap-0.5 text-[11px] sm:text-xs">
                      <span>{pawn.name.split(' ')[0]}</span>
                      {isPremiumChar && (
                        <Crown
                          className={`w-3 h-3 shrink-0 ${
                            active ? 'text-[#F5CE52]' : 'text-[#9A6305]'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Live Editorial Recolor Showcase Stage */}
            <div
              data-testid="coin-color-showcase-stage"
              data-premium-edition={
                isPremiumPawnId(selectedColorPawnId) ? 'collector' : 'standard'
              }
              className={`relative rounded-2xl border-2 border-[#231B15] p-3.5 sm:p-4 flex items-center gap-3.5 sm:gap-5 ${
                isPremiumPawnId(selectedColorPawnId)
                  ? 'bg-gradient-to-br from-[#FAF2DA] via-[#F2EBD9] to-[#EFE1BA] shadow-[0_3px_0_#231B15]'
                  : 'bg-[#F2EBD9]'
              }`}
            >
              <div
                className={`w-24 h-24 sm:w-28 sm:h-28 rounded-2xl border-2 bg-[#FAF5E8] flex items-end justify-center pb-1.5 pt-1.5 shrink-0 ${
                  isPremiumPawnId(selectedColorPawnId)
                    ? 'border-[#B47608] shadow-[0_2px_0_#9A6305]'
                    : 'border-[#231B15]/20'
                }`}
              >
                <MascotStickerSilhouette
                  pawnId={selectedColorPawnId}
                  sizeClassName="w-20 h-20 sm:w-24 sm:h-24"
                  filterSize="lg"
                  contourColor="#F5CE52"
                  colorVariants={previewVariants}
                />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <p
                  className={`text-[11px] font-bold inline-flex items-center gap-1 ${
                    isPremiumPawnId(selectedColorPawnId)
                      ? 'text-[#9A6305]'
                      : 'text-[#1A4D38]'
                  }`}
                >
                  {isPremiumPawnId(selectedColorPawnId) && (
                    <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {isPremiumPawnId(selectedColorPawnId)
                      ? `Edição Especial Premium · ${selectedPawnDef.archetype}`
                      : `Prévia ao vivo · ${selectedPawnDef.archetype}`}
                    {previewColorVariantId ? ' · pré-visualizando' : ''}
                  </span>
                </p>
                <h4 className="font-display text-lg sm:text-xl font-bold text-[#231B15] leading-tight">
                  {selectedPawnDef.name}
                </h4>
                <p className="text-[11.5px] sm:text-xs text-[#5C4C40] leading-snug">
                  {isPremiumPawnId(selectedColorPawnId)
                    ? 'Acabamento de colecionador preservado: combine a variação dourada rosê com a cor alternativa ou volte à edição dourada original quando quiser.'
                    : 'Altera somente a cor principal indicada, preservando contornos, olhos, bico/focinho e traços originais.'}
                </p>
                {isSelectedPawnPremiumLocked && (
                  <p className="text-[11px] font-semibold text-[#9A6305]">
                    Edição de colecionador do plano Premium — pré-visualize as variações aqui e equipe assim que o Premium estiver ativo.
                  </p>
                )}
              </div>
            </div>

            {/* Storefront Grid: 2 columns on mobile, 3–4 on desktop */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
              {/* Original Default Appearance Card */}
              <article
                data-testid={`coin-color-default-${selectedColorPawnId}`}
                data-item-state={isDefaultColorEquipped ? 'equipped' : 'owned'}
                onMouseEnter={() => setPreviewColorVariantId('default')}
                onMouseLeave={() => setPreviewColorVariantId(null)}
                className={`rounded-2xl border-2 overflow-hidden flex flex-col justify-between transition-all ${getEditorialCardShell(
                  isDefaultColorEquipped ? 'equipped' : 'owned'
                )}`}
              >
                <div
                  className={`px-2.5 py-1.5 border-b text-[10.5px] font-bold flex items-center justify-between gap-1 ${
                    isDefaultColorEquipped
                      ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#1A4D38]'
                      : 'bg-[#E9DFC9] text-[#231B15] border-[#231B15]/15'
                  }`}
                >
                  <span className="inline-flex items-center gap-1 truncate">
                    {isDefaultColorEquipped && (
                      <Check className="w-3 h-3 shrink-0" strokeWidth={3} />
                    )}
                    <span className="truncate">
                      {isDefaultColorEquipped ? 'Equipado' : 'Padrão'}
                    </span>
                  </span>
                  <span className="text-[10px] opacity-85 shrink-0">Original</span>
                </div>

                <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                  <div className="space-y-2">
                    <div className="h-20 sm:h-24 rounded-xl border border-[#231B15]/15 bg-[#F2EBD9]/55 flex items-center justify-center">
                      <MascotStickerSilhouette
                        pawnId={selectedColorPawnId}
                        sizeClassName="w-16 h-16 sm:w-18 sm:h-18"
                        filterSize="md"
                        contourColor={
                          isDefaultColorEquipped ? '#F5CE52' : '#FAF5E8'
                        }
                        colorVariants={[]}
                        accessoryId={null}
                      />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="w-3 h-3 rounded-full border border-[#231B15] shrink-0"
                          style={{ backgroundColor: defaultColorMeta.swatchHex }}
                        />
                        <p className="text-xs sm:text-sm font-bold text-[#231B15] leading-snug truncate">
                          {defaultColorMeta.name}
                        </p>
                      </div>
                      <p className="text-[11px] text-[#5C4C40] mt-0.5 leading-snug line-clamp-2">
                        {defaultColorMeta.description}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isDefaultColorEquipped || !onResetPawnColor}
                    onClick={() => onResetPawnColor?.(selectedColorPawnId)}
                    className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border-2 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                      isDefaultColorEquipped
                        ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#1A4D38] cursor-default'
                        : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15] hover:bg-[#F5CE52]/35 cursor-pointer'
                    }`}
                  >
                    {isDefaultColorEquipped && (
                      <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={3} />
                    )}
                    <span className="truncate">
                      {isDefaultColorEquipped ? 'Em uso' : 'Usar padrão'}
                    </span>
                  </button>
                </div>
              </article>

              {/* Unlockable Selective Color Cards */}
              {pawnColorOptions.map((item) => {
                const variantId = item.id as PawnColorCosmeticId;
                const owned = wallet.ownedCosmeticIds.includes(variantId);
                const equipped =
                  canCustomizeColors &&
                  equippedForSelectedPawn.includes(variantId);
                const itemState = !canCustomizeColors
                  ? 'premium_locked'
                  : equipped
                  ? 'equipped'
                  : owned
                  ? 'owned'
                  : 'available';

                return (
                  <article
                    key={item.id}
                    data-testid={`coin-shop-item-${item.id}`}
                    data-item-state={itemState}
                    onMouseEnter={() => setPreviewColorVariantId(variantId)}
                    onMouseLeave={() => setPreviewColorVariantId(null)}
                    className={`rounded-2xl border-2 overflow-hidden flex flex-col justify-between transition-all ${
                      itemState === 'premium_locked'
                        ? 'border-[#B47608]/75 bg-[#FAF5E8] shadow-[0_3px_0_#9A6305]'
                        : getEditorialCardShell(itemState)
                    }`}
                  >
                    <div
                      className={`px-2.5 py-1.5 border-b text-[10.5px] font-bold flex items-center justify-between gap-1 tabular-nums ${
                        itemState === 'equipped'
                          ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#1A4D38]'
                          : itemState === 'owned'
                          ? 'bg-[#E9DFC9] text-[#231B15] border-[#231B15]/15'
                          : itemState === 'premium_locked'
                          ? 'bg-[#FAF2DA] text-[#9A6305] border-[#B47608]/30'
                          : 'bg-[#F2EBD9] text-[#5C4C40] border-[#231B15]/15'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1 truncate">
                        {itemState === 'equipped' && (
                          <Check className="w-3 h-3 shrink-0" strokeWidth={3} />
                        )}
                        {itemState === 'premium_locked' && (
                          <Crown className="w-3 h-3 shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate">
                          {itemState === 'equipped'
                            ? 'Equipado'
                            : itemState === 'owned'
                            ? 'Adquirido'
                            : itemState === 'premium_locked'
                            ? 'Premium'
                            : 'Disponível'}
                        </span>
                      </span>
                      {itemState === 'available' || itemState === 'premium_locked' ? (
                        <span className="px-1.5 py-0.5 rounded-md border border-[#231B15] bg-[#F5CE52] text-[#231B15] font-mono text-[10px] font-extrabold inline-flex items-center gap-0.5 shrink-0">
                          <CoinIcon className="w-2.5 h-2.5 shrink-0" />
                          <span>{item.cost}</span>
                        </span>
                      ) : (
                        <span className="text-[10px] opacity-85 shrink-0">Coleção</span>
                      )}
                    </div>

                    <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                      <div className="space-y-2">
                        <div className="h-20 sm:h-24 rounded-xl border border-[#231B15]/15 bg-[#F2EBD9]/55 flex items-center justify-center">
                          <MascotStickerSilhouette
                            pawnId={selectedColorPawnId}
                            sizeClassName="w-16 h-16 sm:w-18 sm:h-18"
                            filterSize="md"
                            contourColor={equipped ? '#F5CE52' : '#FAF5E8'}
                            colorVariants={[variantId]}
                            accessoryId={null}
                          />
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className="w-3 h-3 rounded-full border border-[#231B15] shrink-0"
                              style={{
                                backgroundColor:
                                  item.swatchHex ?? item.accentHex,
                              }}
                            />
                            <p className="text-xs sm:text-sm font-bold text-[#231B15] leading-snug truncate">
                              {item.name}
                            </p>
                          </div>
                          <p className="text-[11px] text-[#5C4C40] mt-0.5 leading-snug line-clamp-2">
                            {item.description}
                          </p>
                        </div>
                      </div>

                      {!canCustomizeColors ? (
                        <button
                          type="button"
                          data-testid={`coin-color-premium-lock-${item.id}`}
                          onClick={() =>
                            onRequestPremium?.('pawn_colors', item.name)
                          }
                          className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border-2 border-[#B47608] bg-[#FAF2DA] hover:bg-[#F5CE52]/40 text-[#231B15] text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                        >
                          <Lock
                            className="w-3 h-3 text-[#9A6305] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">Premium</span>
                        </button>
                      ) : owned ? (
                        <button
                          type="button"
                          data-testid={`coin-toggle-color-${item.id}`}
                          onClick={() => onToggleEquipCosmetic(item.id)}
                          className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border-2 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                            equipped
                              ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#1A4D38] hover:bg-[#143C2B]'
                              : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15] hover:bg-[#F5CE52]/35'
                          }`}
                        >
                          {equipped && (
                            <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={3} />
                          )}
                          <span className="truncate">
                            {equipped ? 'Equipado' : 'Equipar cor'}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid={`coin-buy-cosmetic-${item.id}`}
                          disabled={!canAfford(item.cost)}
                          onClick={() => onBuyCosmetic(item.id)}
                          className="w-full board-button bg-[#F5CE52] text-[#231B15] min-h-[38px] px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed tabular-nums"
                        >
                          <CoinIcon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Desbloquear ({item.cost})</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'cosmetics' && (
          <div className="space-y-5">
            <div className="pb-2.5 border-b border-[#231B15]/15 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#231B15]">
                Acessórios e Molduras
              </h3>
              <p className="text-xs font-semibold text-[#5C4C40] tabular-nums">
                {ownedAccessoriesFramesCount} de {accessories.length + frames.length} colecionáveis adquiridos
              </p>
            </div>

            {/* Compact Mascot Switcher for Independent Accessory Bust Preview */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#231B15]">
                  Provar acessórios em outro mascote{' '}
                  <span className="font-normal text-[#5C4C40]">
                    (prévia visual · não altera seu mascote ativo)
                  </span>
                </p>
                {accessoryPreview.isDifferentFromActivePawn && (
                  <button
                    type="button"
                    data-testid="coin-accessory-pawn-reset"
                    onClick={() => setSelectedAccessoryPawnId(profile.pawnId)}
                    className="text-[11px] font-bold text-[#1A4D38] hover:underline cursor-pointer"
                  >
                    Voltar para {getPawnDefinition(profile.pawnId).name.split(' ')[0]}
                  </button>
                )}
              </div>

              <div
                role="tablist"
                aria-label="Escolher mascote para pré-visualizar acessórios"
                data-testid="coin-accessory-pawn-selector"
                className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 sm:gap-2"
              >
                {ALL_PAWNS.map((pawn) => {
                  const active = pawn.id === accessoryPreview.previewPawnId;
                  const isPremiumChar = isPremiumPawnId(pawn.id);
                  const isPlayerActivePawn = pawn.id === profile.pawnId;
                  const equippedForPawn = getEquippedPawnColorVariants(
                    wallet,
                    pawn.id,
                    planTier
                  );
                  return (
                    <button
                      key={pawn.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`coin-accessory-pawn-tab-${pawn.id}`}
                      data-premium-edition={isPremiumChar ? 'collector' : 'standard'}
                      onClick={() => setSelectedAccessoryPawnId(pawn.id)}
                      className={`px-2 py-1.5 min-h-[42px] rounded-xl border-2 text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] ${
                        active
                          ? isPremiumChar
                            ? 'bg-[#231B15] text-[#F5CE52] border-[#231B15] shadow-[0_2px_0_#B47608]'
                            : 'bg-[#1A4D38] text-[#FAF5E8] border-[#231B15] shadow-[0_2px_0_#231B15]'
                          : isPremiumChar
                          ? 'bg-[#FAF2DA] text-[#231B15] border-[#B47608]/75 hover:border-[#231B15]'
                          : 'bg-[#F2EBD9] text-[#231B15] border-[#231B15]/25 hover:border-[#231B15]'
                      }`}
                    >
                      <MascotStickerSilhouette
                        pawnId={pawn.id}
                        sizeClassName="w-6 h-6"
                        filterSize="xs"
                        contourColor={active || isPremiumChar ? '#F5CE52' : '#FAF5E8'}
                        colorVariants={equippedForPawn}
                        accessoryId={null}
                      />
                      <span className="leading-none flex items-center gap-0.5 text-[11px] sm:text-xs">
                        <span>{pawn.name.split(' ')[0]}</span>
                        {isPremiumChar && (
                          <Crown
                            className={`w-3 h-3 shrink-0 ${
                              active ? 'text-[#F5CE52]' : 'text-[#9A6305]'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                        {isPlayerActivePawn && !active && (
                          <span
                            aria-label="Seu mascote ativo"
                            className="w-1.5 h-1.5 rounded-full bg-[#1A4D38] shrink-0"
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Editorial Profile + Trail Pawn Preview */}
            <CollectorFrameWrapper
              frameId={wallet.equippedFrameId}
              className="bg-[#F2EBD9] border-2 border-[#231B15] p-3.5 sm:p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    data-testid="coin-shop-trail-pawn-preview"
                    data-preview-pawn-id={accessoryPreview.previewPawnId}
                    className="shrink-0 px-3 py-1.5 rounded-xl border border-[#231B15]/20 bg-[#FAF5E8] flex flex-col items-center justify-center"
                  >
                    <BoardPawnStandee
                      pawnId={accessoryPreview.previewPawnId}
                      isCurrentUser={true}
                      playerName={profile.name}
                      equippedFrameId={wallet.equippedFrameId}
                      equippedAccessoryId={
                        previewAccessoryId ?? effectiveEquippedAccessoryId
                      }
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[#5C4C40] leading-snug">
                      {accessoryPreview.isDifferentFromActivePawn
                        ? `Prévia em ${accessoryPreviewPawnDef.name} · seu mascote ativo continua ${getPawnDefinition(profile.pawnId).name}`
                        : 'Prévia no perfil e na trilha · acessório no busto e base da moldura'}
                    </p>
                    <p className="font-display text-base sm:text-lg font-bold text-[#231B15] mt-0.5 truncate">
                      {profile.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-xs text-[#5C4C40]">
                      <span>{accessoryPreviewPawnDef.name}</span>
                      {(previewAccessoryId ?? effectiveEquippedAccessoryId) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <CollectorAccessoryBadge
                            accessoryId={
                              previewAccessoryId ?? effectiveEquippedAccessoryId
                            }
                            size="sm"
                          />
                        </>
                      )}
                    </div>
                    {accessoryPreview.isPremiumPreviewLocked && (
                      <p className="text-[11px] font-semibold text-[#9A6305] mt-0.5">
                        Mascote exclusivo do plano Premium — acessórios clássicos funcionam em todos os mascotes.
                      </p>
                    )}
                  </div>
                </div>
                <span className="text-xs font-bold text-[#1A4D38] tabular-nums">
                  Ofensiva: {currentStreak}{' '}
                  {currentStreak === 1 ? 'dia' : 'dias'}
                </span>
              </div>
            </CollectorFrameWrapper>

            {/* Special Featured Premium Collection: Mundo Bruxo */}
            <section
              data-testid="coin-shop-mundo-bruxo-section"
              data-premium-locked={canUseMundoBruxo ? 'false' : 'true'}
              data-expanded={expandedCosmeticSections.mundoBruxo ? 'true' : 'false'}
              className="rounded-2xl border-2 border-[#231B15] bg-gradient-to-b from-[#FAF2DA]/90 to-[#F2EBD9]/75 overflow-hidden shadow-[0_2px_0_#231B15]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 sm:p-4">
                <button
                  type="button"
                  data-testid="coin-shop-mundo-bruxo-toggle"
                  aria-expanded={expandedCosmeticSections.mundoBruxo}
                  aria-controls="coin-shop-mundo-bruxo-grid"
                  onClick={() => toggleCosmeticSection('mundoBruxo')}
                  className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] rounded-xl"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-display text-base sm:text-lg font-extrabold text-[#231B15] leading-tight">
                        Mundo Bruxo
                      </h4>
                      <span
                        data-testid="coin-shop-mundo-bruxo-badge"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#231B15] bg-[#231B15] text-[#F5CE52] text-[10.5px] font-extrabold tracking-tight"
                      >
                        <Crown className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>Mundo Bruxo · Premium</span>
                      </span>
                      <span className="text-[11px] font-bold text-[#5C4C40] tabular-nums">
                        {mundoBruxoAccessories.length} itens
                      </span>
                    </div>
                    <p className="text-xs text-[#5C4C40] leading-snug">
                      {canUseMundoBruxo
                        ? 'Coleção especial de acessórios de escola de magia · 35 a 60 moedas · 100% estético.'
                        : 'Vitrine especial · Exclusivo Plano Premium — expanda para experimentar a prévia nos mascotes.'}
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#231B15]/20 bg-[#FAF5E8]/90 group-hover:border-[#231B15] text-[11px] font-bold text-[#231B15] shrink-0 transition-colors">
                    <span className="hidden sm:inline">
                      {expandedCosmeticSections.mundoBruxo ? 'Recolher' : 'Ver coleção'}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#1A4D38] transition-transform duration-200 ${
                        expandedCosmeticSections.mundoBruxo ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </span>
                </button>

                {!canUseMundoBruxo && onRequestPremium && (
                  <button
                    type="button"
                    data-testid="coin-shop-mundo-bruxo-upgrade"
                    onClick={() =>
                      onRequestPremium('premium_accessories', 'Coleção Mundo Bruxo')
                    }
                    className="board-button bg-[#F5CE52] text-[#231B15] px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Desbloquear com Premium</span>
                  </button>
                )}
              </div>

              {expandedCosmeticSections.mundoBruxo && (
              <div
                id="coin-shop-mundo-bruxo-grid"
                className="px-3 sm:px-4 pb-3 sm:pb-4 pt-3 border-t border-[#231B15]/15 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5"
              >
                {mundoBruxoAccessories.map((item) => {
                  const owned = wallet.ownedCosmeticIds.includes(item.id);
                  const isLockedByPlan = !canUseMundoBruxo;
                  const equipped =
                    !isLockedByPlan && effectiveEquippedAccessoryId === item.id;
                  const itemState = isLockedByPlan
                    ? 'locked_premium'
                    : equipped
                    ? 'equipped'
                    : owned
                    ? 'owned'
                    : 'available';

                  return (
                    <article
                      key={item.id}
                      data-testid={`coin-shop-item-${item.id}`}
                      data-item-state={itemState}
                      data-premium-exclusive="true"
                      onMouseEnter={() => setPreviewAccessoryId(item.id)}
                      onMouseLeave={() => setPreviewAccessoryId(null)}
                      onFocus={() => setPreviewAccessoryId(item.id)}
                      onBlur={() => setPreviewAccessoryId(null)}
                      className={`rounded-2xl border-2 overflow-hidden flex flex-col justify-between transition-all ${
                        isLockedByPlan
                          ? 'bg-[#FAF5E8]/95 border-[#B47608]/80 shadow-[0_2px_0_rgba(180,118,8,0.28)]'
                          : getEditorialCardShell(
                              itemState as 'available' | 'owned' | 'equipped'
                            )
                      }`}
                    >
                      <div
                        className={`px-2.5 py-1.5 border-b text-[10.5px] font-bold flex items-center justify-between gap-1 tabular-nums ${
                          isLockedByPlan
                            ? 'bg-[#231B15] text-[#F5CE52] border-[#231B15]'
                            : itemState === 'equipped'
                            ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#1A4D38]'
                            : itemState === 'owned'
                            ? 'bg-[#E9DFC9] text-[#231B15] border-[#231B15]/15'
                            : 'bg-[#F2EBD9] text-[#5C4C40] border-[#231B15]/15'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1 truncate">
                          {isLockedByPlan ? (
                            <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                          ) : itemState === 'equipped' ? (
                            <Check className="w-3 h-3 shrink-0" strokeWidth={3} />
                          ) : (
                            <Crown className="w-3 h-3 shrink-0 text-[#9A6305]" aria-hidden="true" />
                          )}
                          <span className="truncate">
                            {isLockedByPlan
                              ? 'Exclusivo Premium'
                              : itemState === 'equipped'
                              ? 'Equipado'
                              : itemState === 'owned'
                              ? 'Adquirido'
                              : 'Premium'}
                          </span>
                        </span>
                        {isLockedByPlan || itemState === 'available' ? (
                          <span className="px-1.5 py-0.5 rounded-md border border-[#231B15] bg-[#F5CE52] text-[#231B15] font-mono text-[10px] font-extrabold inline-flex items-center gap-0.5 shrink-0">
                            <CoinIcon className="w-2.5 h-2.5 shrink-0" />
                            <span>{item.cost}</span>
                          </span>
                        ) : (
                          <span className="text-[10px] opacity-85 shrink-0">Mundo Bruxo</span>
                        )}
                      </div>

                      <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                        <div className="space-y-2">
                          <div className="relative h-22 sm:h-24 rounded-xl border border-[#B47608]/30 bg-[#F2EBD9]/70 flex items-end justify-center pb-1.5 pt-2.5 overflow-visible">
                            <MascotStickerSilhouette
                              pawnId={accessoryPreview.previewPawnId}
                              sizeClassName="w-16 h-16 sm:w-18 sm:h-18"
                              filterSize="md"
                              contourColor={equipped || isLockedByPlan ? '#F5CE52' : '#FAF5E8'}
                              colorVariants={equippedColorsForAccessoryPawn}
                              accessoryId={item.id}
                            />
                            {isLockedByPlan && (
                              <span
                                aria-hidden="true"
                                className="absolute top-1.5 right-1.5 w-6 h-6 rounded-lg bg-[#231B15] text-[#F5CE52] border border-[#F5CE52]/60 flex items-center justify-center shadow-sm"
                              >
                                <Lock className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                          <div>
                            <p className="text-xs sm:text-sm font-bold text-[#231B15] leading-snug">
                              {item.name}
                            </p>
                            <p className="text-[11px] text-[#5C4C40] mt-0.5 leading-snug line-clamp-2">
                              {item.description}
                            </p>
                          </div>
                        </div>

                        {isLockedByPlan ? (
                          <button
                            type="button"
                            data-testid={`coin-locked-premium-cosmetic-${item.id}`}
                            onClick={() =>
                              onRequestPremium?.('premium_accessories', item.name)
                            }
                            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border-2 border-[#231B15] bg-[#231B15] text-[#F5CE52] hover:bg-[#352A21] text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">Exclusivo Premium</span>
                          </button>
                        ) : owned ? (
                          <button
                            type="button"
                            data-testid={`coin-toggle-accessory-${item.id}`}
                            onClick={() => onToggleEquipCosmetic(item.id)}
                            className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border-2 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                              equipped
                                ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#1A4D38] hover:bg-[#143C2B]'
                                : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15] hover:bg-[#F5CE52]/35'
                            }`}
                          >
                            {equipped && (
                              <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={3} />
                            )}
                            <span className="truncate">
                              {equipped ? 'Equipado · Remover' : 'Equipar'}
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid={`coin-buy-cosmetic-${item.id}`}
                            disabled={!canAfford(item.cost)}
                            onClick={() => onBuyCosmetic(item.id)}
                            className="w-full board-button bg-[#F5CE52] text-[#231B15] min-h-[38px] px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed tabular-nums"
                          >
                            <CoinIcon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Desbloquear ({item.cost})</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              )}
            </section>

            {/* Classic Mascot Bust Accessories Vitrine — Expandable Collection */}
            <section
              data-testid="coin-shop-classic-accessories-section"
              data-expanded={
                expandedCosmeticSections.classicAccessories ? 'true' : 'false'
              }
              className="rounded-2xl border-2 border-[#231B15]/25 bg-[#F2EBD9]/55 overflow-hidden"
            >
              <button
                type="button"
                data-testid="coin-shop-classic-accessories-toggle"
                aria-expanded={expandedCosmeticSections.classicAccessories}
                aria-controls="coin-shop-classic-accessories-grid"
                onClick={() => toggleCosmeticSection('classicAccessories')}
                className="w-full p-3 sm:p-4 flex items-center justify-between gap-3 text-left cursor-pointer group hover:bg-[#F2EBD9]/90 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1A4D38]"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-display text-base sm:text-lg font-bold text-[#231B15] leading-tight">
                      Acessórios para Mascotes
                    </h4>
                    <span className="text-[11px] font-bold text-[#5C4C40] tabular-nums">
                      {classicAccessories.length} itens
                    </span>
                  </div>
                  <p className="text-xs font-medium text-[#5C4C40] tabular-nums">
                    Coleção clássica · 30 a 60 moedas
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#231B15]/20 bg-[#FAF5E8] group-hover:border-[#231B15] text-[11px] font-bold text-[#231B15] shrink-0 transition-colors">
                  <span className="hidden sm:inline">
                    {expandedCosmeticSections.classicAccessories
                      ? 'Recolher'
                      : 'Ver coleção'}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#1A4D38] transition-transform duration-200 ${
                      expandedCosmeticSections.classicAccessories ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </span>
              </button>

              {expandedCosmeticSections.classicAccessories && (
              <div
                id="coin-shop-classic-accessories-grid"
                className="px-3 sm:px-4 pb-3 sm:pb-4 pt-3 border-t border-[#231B15]/12 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5"
              >
                {classicAccessories.map((item) => {
                  const owned = wallet.ownedCosmeticIds.includes(item.id);
                  const equipped = effectiveEquippedAccessoryId === item.id;
                  const itemState = equipped
                    ? 'equipped'
                    : owned
                    ? 'owned'
                    : 'available';

                  return (
                    <article
                      key={item.id}
                      data-testid={`coin-shop-item-${item.id}`}
                      data-item-state={itemState}
                      onMouseEnter={() => setPreviewAccessoryId(item.id)}
                      onMouseLeave={() => setPreviewAccessoryId(null)}
                      onFocus={() => setPreviewAccessoryId(item.id)}
                      onBlur={() => setPreviewAccessoryId(null)}
                      className={`rounded-2xl border-2 overflow-hidden flex flex-col justify-between transition-all ${getEditorialCardShell(
                        itemState
                      )}`}
                    >
                      <div
                        className={`px-2.5 py-1.5 border-b text-[10.5px] font-bold flex items-center justify-between gap-1 tabular-nums ${
                          itemState === 'equipped'
                            ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#1A4D38]'
                            : itemState === 'owned'
                            ? 'bg-[#E9DFC9] text-[#231B15] border-[#231B15]/15'
                            : 'bg-[#F2EBD9] text-[#5C4C40] border-[#231B15]/15'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1 truncate">
                          {itemState === 'equipped' && (
                            <Check className="w-3 h-3 shrink-0" strokeWidth={3} />
                          )}
                          <span className="truncate">
                            {itemState === 'equipped'
                              ? 'Equipado'
                              : itemState === 'owned'
                              ? 'Adquirido'
                              : 'Disponível'}
                          </span>
                        </span>
                        {itemState === 'available' ? (
                          <span className="px-1.5 py-0.5 rounded-md border border-[#231B15] bg-[#F5CE52] text-[#231B15] font-mono text-[10px] font-extrabold inline-flex items-center gap-0.5 shrink-0">
                            <CoinIcon className="w-2.5 h-2.5 shrink-0" />
                            <span>{item.cost}</span>
                          </span>
                        ) : (
                          <span className="text-[10px] opacity-85 shrink-0">Acessório</span>
                        )}
                      </div>

                      <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                        <div className="space-y-2">
                          <div className="h-22 sm:h-24 rounded-xl border border-[#231B15]/15 bg-[#F2EBD9]/55 flex items-end justify-center pb-1.5 pt-2.5 overflow-visible">
                            <MascotStickerSilhouette
                              pawnId={accessoryPreview.previewPawnId}
                              sizeClassName="w-16 h-16 sm:w-18 sm:h-18"
                              filterSize="md"
                              contourColor={equipped ? '#F5CE52' : '#FAF5E8'}
                              colorVariants={equippedColorsForAccessoryPawn}
                              accessoryId={item.id}
                            />
                          </div>
                          <div>
                            <p className="text-xs sm:text-sm font-bold text-[#231B15] leading-snug">
                              {item.name}
                            </p>
                            <p className="text-[11px] text-[#5C4C40] mt-0.5 leading-snug line-clamp-2">
                              {item.description}
                            </p>
                          </div>
                        </div>

                        {owned ? (
                          <button
                            type="button"
                            data-testid={`coin-toggle-accessory-${item.id}`}
                            onClick={() => onToggleEquipCosmetic(item.id)}
                            className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border-2 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                              equipped
                                ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#1A4D38] hover:bg-[#143C2B]'
                                : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15] hover:bg-[#F5CE52]/35'
                            }`}
                          >
                            {equipped && (
                              <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={3} />
                            )}
                            <span className="truncate">
                              {equipped ? 'Equipado · Remover' : 'Equipar'}
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid={`coin-buy-cosmetic-${item.id}`}
                            disabled={!canAfford(item.cost)}
                            onClick={() => onBuyCosmetic(item.id)}
                            className="w-full board-button bg-[#F5CE52] text-[#231B15] min-h-[38px] px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed tabular-nums"
                          >
                            <CoinIcon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Desbloquear ({item.cost})</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              )}
            </section>

            {/* Frames Vitrine — Expandable Collection */}
            <section
              data-testid="coin-shop-frames-section"
              data-expanded={expandedCosmeticSections.frames ? 'true' : 'false'}
              className="rounded-2xl border-2 border-[#231B15]/25 bg-[#F2EBD9]/55 overflow-hidden"
            >
              <button
                type="button"
                data-testid="coin-shop-frames-toggle"
                aria-expanded={expandedCosmeticSections.frames}
                aria-controls="coin-shop-frames-grid"
                onClick={() => toggleCosmeticSection('frames')}
                className="w-full p-3 sm:p-4 flex items-center justify-between gap-3 text-left cursor-pointer group hover:bg-[#F2EBD9]/90 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1A4D38]"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-display text-base sm:text-lg font-bold text-[#231B15] leading-tight">
                      Molduras Editoriais de Perfil
                    </h4>
                    <span className="text-[11px] font-bold text-[#5C4C40] tabular-nums">
                      {frames.length} itens
                    </span>
                  </div>
                  <p className="text-xs font-medium text-[#5C4C40] tabular-nums">
                    Base na trilha e ex-libris · 40 a 80 moedas
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#231B15]/20 bg-[#FAF5E8] group-hover:border-[#231B15] text-[11px] font-bold text-[#231B15] shrink-0 transition-colors">
                  <span className="hidden sm:inline">
                    {expandedCosmeticSections.frames ? 'Recolher' : 'Ver coleção'}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#1A4D38] transition-transform duration-200 ${
                      expandedCosmeticSections.frames ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </span>
              </button>

              {expandedCosmeticSections.frames && (
              <div
                id="coin-shop-frames-grid"
                className="px-3 sm:px-4 pb-3 sm:pb-4 pt-3 border-t border-[#231B15]/12 grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5"
              >
                {frames.map((item) => {
                  const owned = wallet.ownedCosmeticIds.includes(item.id);
                  const equipped = wallet.equippedFrameId === item.id;
                  const itemState = equipped
                    ? 'equipped'
                    : owned
                    ? 'owned'
                    : 'available';

                  return (
                    <article
                      key={item.id}
                      data-testid={`coin-shop-item-${item.id}`}
                      data-item-state={itemState}
                      className={`rounded-2xl border-2 overflow-hidden flex flex-col justify-between transition-all ${getEditorialCardShell(
                        itemState
                      )}`}
                    >
                      <div
                        className={`px-2.5 py-1.5 border-b text-[10.5px] font-bold flex items-center justify-between gap-1 tabular-nums ${
                          itemState === 'equipped'
                            ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#1A4D38]'
                            : itemState === 'owned'
                            ? 'bg-[#E9DFC9] text-[#231B15] border-[#231B15]/15'
                            : 'bg-[#F2EBD9] text-[#5C4C40] border-[#231B15]/15'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1 truncate">
                          {itemState === 'equipped' && (
                            <Check className="w-3 h-3 shrink-0" strokeWidth={3} />
                          )}
                          <span className="truncate">
                            {itemState === 'equipped'
                              ? 'Equipada'
                              : itemState === 'owned'
                              ? 'Adquirida'
                              : 'Disponível'}
                          </span>
                        </span>
                        {itemState === 'available' ? (
                          <span className="px-1.5 py-0.5 rounded-md border border-[#231B15] bg-[#F5CE52] text-[#231B15] font-mono text-[10px] font-extrabold inline-flex items-center gap-0.5 shrink-0">
                            <CoinIcon className="w-2.5 h-2.5 shrink-0" />
                            <span>{item.cost}</span>
                          </span>
                        ) : (
                          <span className="text-[10px] opacity-85 shrink-0">Moldura</span>
                        )}
                      </div>

                      <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                        <div className="space-y-2">
                          <CollectorFrameWrapper
                            frameId={item.id}
                            className="h-14 sm:h-16 bg-[#F2EBD9] border border-[#231B15] flex flex-col items-center justify-center gap-1 text-[9.5px] sm:text-[10px] font-bold text-[#231B15] px-1 text-center"
                          >
                            <PawnFramePedestal frameId={item.id} size="md" className="mt-0" />
                            <span className="leading-none">Base na trilha + Ex-Libris</span>
                          </CollectorFrameWrapper>
                          <div>
                            <p className="text-xs sm:text-sm font-bold text-[#231B15] leading-snug">
                              {item.name}
                            </p>
                            <p className="text-[11px] text-[#5C4C40] mt-0.5 leading-snug line-clamp-2">
                              {item.description}
                            </p>
                          </div>
                        </div>

                        {owned ? (
                          <button
                            type="button"
                            onClick={() => onToggleEquipCosmetic(item.id)}
                            className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border-2 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                              equipped
                                ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#1A4D38] hover:bg-[#143C2B]'
                                : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15] hover:bg-[#F5CE52]/35'
                            }`}
                          >
                            {equipped && (
                              <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={3} />
                            )}
                            <span className="truncate">
                              {equipped ? 'Equipada · Remover' : 'Equipar'}
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid={`coin-buy-cosmetic-${item.id}`}
                            disabled={!canAfford(item.cost)}
                            onClick={() => onBuyCosmetic(item.id)}
                            className="w-full board-button bg-[#F5CE52] text-[#231B15] min-h-[38px] px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed tabular-nums"
                          >
                            <CoinIcon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Desbloquear ({item.cost})</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'history' && (
          <div className="space-y-4">
            <div className="pb-2.5 border-b border-[#231B15]/15">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#1A4D38]">
                Transparência &amp; Idempotência
              </p>
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#231B15] mt-0.5">
                Como ganhar &amp; Extrato
              </h3>
            </div>

            <div className="rounded-2xl border-2 border-[#231B15] bg-[#F2EBD9] p-3.5 sm:p-5 space-y-2">
              <h4 className="font-display text-base font-bold text-[#231B15]">
                Fontes de moedas no Lendora
              </h4>
              <ul className="space-y-1.5 text-xs text-[#231B15] list-disc pl-4 tabular-nums leading-relaxed">
                <li>
                  <strong>Sessão válida (10+ min):</strong> +5 moedas (10–24 min), +10 moedas (25–39 min) ou +15 moedas (40+ min). Nunca credita em Modo Demo ou sessões descartadas abaixo de 10 min.
                </li>
                <li>
                  <strong>Marcos de ofensiva (1× por marco):</strong> +15 (3 dias), +30 (7 dias), +50 (14 dias) e +100 (30 dias).
                </li>
                <li>
                  <strong>Concluir um livro:</strong> +{COIN_REWARDS_CONFIG.bookCompletionCoins} moedas (1× por livro).
                </li>
                <li>
                  <strong>Bingo 4×4 (em moedas, sem avanço direto de casas):</strong> +{COIN_REWARDS_CONFIG.bingoLineCoins} moedas por linha fechada e +{COIN_REWARDS_CONFIG.bingoFullCardCoins} moedas pela cartela cheia (1× por linha/cartela).
                </li>
                <li>
                  <strong>Troféus e Relíquias (em moedas, sem avanço direto de casas):</strong> +{COIN_REWARDS_CONFIG.trophyUnlockCoins} moedas por conquista desbloqueada (1× por troféu).
                </li>
                <li>
                  <strong>Desafio Coletivo do Clube:</strong> +{COIN_REWARDS_CONFIG.clubChallengeCoins} moedas ao concluir com contribuição válida (&gt; 0 min/páginas), 1× por ciclo.
                </li>
                <li>
                  <strong>Baús de Desafio na trilha (opcionais):</strong> +20 a +40 moedas extras ao aceitar um baú já alcançado e concluir uma sessão válida maior (+25 a +35 min, 1× por baú, sem contar como casa).
                </li>
                <li>
                  <strong>Indicação de amigos leitores (até 3 amigos):</strong> +150 (1º amigo), +150 (2º amigo) e +200 moedas (3º amigo) = até 500 moedas, após cada amigo indicado concluir 1 sessão válida de 10+ min fora do Modo Demo e você clicar em <strong>Verificar convites</strong>.
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C4C40] tabular-nums">
                <span className="font-bold text-[#231B15]">
                  Movimentações recentes
                </span>
                <span>
                  Total ganho: <strong className="text-[#1A4D38]">+{wallet.totalEarned}</strong>
                  {' · '}
                  Gasto: <strong className="text-[#D63B27]">-{wallet.totalSpent}</strong>
                </span>
              </div>

              {wallet.ledger.length === 0 ? (
                <p className="text-xs text-[#5C4C40] py-6 text-center border-2 border-dashed border-[#231B15]/20 rounded-xl bg-[#F2EBD9]/40">
                  Conclua sua primeira sessão válida de leitura (10+ min) para ganhar suas primeiras moedas.
                </p>
              ) : (
                <div className="divide-y divide-[#231B15]/12 rounded-xl border-2 border-[#231B15]/20 bg-[#FAF5E8] overflow-hidden">
                  {wallet.ledger.slice(0, 25).map((entry) => (
                    <div
                      key={entry.id}
                      className="px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#231B15] truncate">
                          {entry.title}
                        </p>
                        <p className="text-[11px] text-[#5C4C40] tabular-nums">
                          {new Date(entry.createdAt).toLocaleDateString('pt-BR')}
                        </p>
                      </div>
                      <span
                        className={`font-mono font-bold tabular-nums shrink-0 ${
                          entry.kind === 'earn'
                            ? 'text-[#1A4D38]'
                            : entry.kind === 'spend'
                            ? 'text-[#D63B27]'
                            : 'text-[#5C4C40]'
                        }`}
                      >
                        {entry.kind === 'earn'
                          ? `+${entry.amount}`
                          : entry.kind === 'spend'
                          ? `-${entry.amount}`
                          : 'Aplicado'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );

  if (isPageMode) {
    return (
      <section
        aria-labelledby="coin-shop-modal-title"
        data-testid="coin-shop-page"
        className="w-full max-w-5xl mx-auto min-h-0 flex flex-col"
      >
        {storefrontContent}
      </section>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 h-[100dvh] max-h-[100dvh] bg-[#231B15]/65 flex items-center justify-center p-2 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="coin-shop-modal-title"
      data-testid="coin-shop-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {storefrontContent}
    </div>
  );
};
