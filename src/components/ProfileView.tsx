import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Crown,
  Download,
  History,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Sliders,
  Upload,
  UserRound,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  GAME_CONFIG,
  getPawnDefinition,
  isPremiumPawnId,
} from '@/src/config/gameConfig';
import { computeReadingStatistics } from '@/src/engine/gameEngine';
import type {
  CloudAuthUser,
  CloudSyncStatus,
  GameSaveData,
  PawnId,
  PlayerProfile,
} from '@/src/types/game';
import {
  CharacterSelectionGrid,
  MascotStickerSilhouette,
} from '@/src/components/CharacterMascots';
import {
  CloudDiagnosticPanel,
  CloudSyncBadge,
} from '@/src/components/CloudSyncModals';
import { PWAInstallButton } from '@/src/components/PWAInstallButton';
import { PrivacyBetaModal } from '@/src/components/PrivacyBetaModal';
import {
  exportSaveAsJson,
  getPreImportBackupPair,
  hasPreImportBackups,
} from '@/src/storage/persistence';
import {
  hasSubstantiveProgress,
  listAvailableLocalImportCandidates,
} from '@/src/firebase/cloudImport';
import type { CloudSyncDiagnosticReport } from '@/src/firebase/cloudSyncDiagnostics';
import type { ReadingStreakSummary } from '@/src/engine/readingStreak';
import {
  canUsePawnColorCustomization,
  createDefaultFreeEntitlement,
  sanitizePawnIdForPlan,
  type PremiumFeatureKey,
  type UserPlanEntitlement,
} from '@/src/types/plan';
import type {
  CoinCosmeticId,
  CoinWalletState,
  PawnColorCosmeticId,
} from '@/src/types/coins';
import {
  CoinIcon,
  CollectorAccessoryBadge,
  CollectorFrameWrapper,
  MascotAccessoryGlyph,
} from '@/src/components/coins/CoinCollectorVisuals';
import {
  COIN_SHOP_CONFIG,
  getEquippedPawnColorVariants,
  getMascotAccessoryCatalog,
  getPawnColorCatalog,
  PAWN_DEFAULT_COLOR_METADATA,
} from '@/src/engine/coinEconomy';

type ProfileSectionTab = 'perfil' | 'configuracoes';

interface ProfileViewProps {
  saveData: GameSaveData;
  hasActiveMission: boolean;
  hasPreDemoBackup: boolean;
  cloudUser: CloudAuthUser | null;
  cloudStatus: CloudSyncStatus;
  cloudError: string | null;
  cloudDiagnostic?: CloudSyncDiagnosticReport | null;
  cloudRevision: number;
  cloudMigratedFromLocal: boolean;
  lastSyncedAt: string | null;
  authBusy: boolean;
  showRedirectFallback: boolean;
  initialSection?: ProfileSectionTab;
  onSignInGoogle: () => void;
  onSignInGoogleRedirect: () => void;
  onSignOutGoogle: () => void;
  onRetryCloudSync: () => void;
  onReloadFromCloud: () => void;
  onOpenCloudImport: (initialJson?: { fileName: string; jsonText: string }) => void;
  onUpdateProfile: (
    patch: Partial<
      Pick<
        PlayerProfile,
        | 'name'
        | 'readerTitle'
        | 'pawnId'
        | 'soundEnabled'
        | 'demoSpeedTimer'
        | 'dailyQuickMissionLimit'
      >
    >
  ) => void;
  onRestorePreDemo: () => void;
  onImportSave: (jsonText: string) => boolean;
  onResetAdventure: () => void;
  streakSummary?: ReadingStreakSummary;
  planEntitlement?: UserPlanEntitlement;
  onRequestPremium?: (feature: PremiumFeatureKey, contextLabel?: string) => void;
  coinWallet?: CoinWalletState;
  onOpenCoinShop?: () => void;
  onBuyCosmetic?: (id: CoinCosmeticId) => void;
  onToggleEquipCosmetic?: (id: CoinCosmeticId) => void;
  onResetPawnColor?: (pawnId: PawnId) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  saveData,
  hasActiveMission,
  hasPreDemoBackup,
  cloudUser,
  cloudStatus,
  cloudError,
  cloudDiagnostic = null,
  cloudRevision,
  cloudMigratedFromLocal,
  lastSyncedAt,
  authBusy,
  showRedirectFallback,
  initialSection = 'perfil',
  onSignInGoogle,
  onSignInGoogleRedirect,
  onSignOutGoogle,
  onRetryCloudSync,
  onReloadFromCloud,
  onOpenCloudImport,
  onUpdateProfile,
  onRestorePreDemo,
  onImportSave,
  onResetAdventure,
  streakSummary,
  planEntitlement = createDefaultFreeEntitlement(),
  onRequestPremium,
  coinWallet,
  onOpenCoinShop,
  onBuyCosmetic,
  onToggleEquipCosmetic,
  onResetPawnColor,
}) => {
  const { profile, board, dailyProgress, books, missionHistory } = saveData;
  const planTier = planEntitlement.tier;
  const isPremiumPlan = planTier === 'premium';

  const [activeSection, setActiveSection] =
    useState<ProfileSectionTab>(initialSection);
  const [name, setName] = useState(profile.name);
  const [pawnId, setPawnId] = useState<PawnId>(profile.pawnId);
  const [dailyLimit, setDailyLimit] = useState(profile.dailyQuickMissionLimit);
  const [soundEnabled, setSoundEnabled] = useState(profile.soundEnabled);
  const [demoSpeedTimer, setDemoSpeedTimer] = useState(profile.demoSpeedTimer);

  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showPrivacyBetaModal, setShowPrivacyBetaModal] = useState(false);
  const [avatarImgError, setAvatarImgError] = useState(false);
  const [previewColorVariantId, setPreviewColorVariantId] = useState<
    PawnColorCosmeticId | 'default' | null
  >(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setAvatarImgError(false);
  }, [cloudUser?.photoURL]);

  useEffect(() => {
    setName(profile.name);
    setPawnId(profile.pawnId);
    setDailyLimit(profile.dailyQuickMissionLimit);
    setSoundEnabled(profile.soundEnabled);
    setDemoSpeedTimer(profile.demoSpeedTimer);
  }, [
    profile.name,
    profile.pawnId,
    profile.dailyQuickMissionLimit,
    profile.soundEnabled,
    profile.demoSpeedTimer,
  ]);

  useEffect(() => {
    setPreviewColorVariantId(null);
  }, [pawnId]);

  const showSavedFeedback = (message: string) => {
    setSavedToast(message);
    window.setTimeout(() => setSavedToast(null), 2500);
  };

  const handleSaveProfileIdentity = (e: React.FormEvent) => {
    e.preventDefault();
    const safePawn = sanitizePawnIdForPlan(pawnId, planTier, 'owl');
    onUpdateProfile({
      name: name.trim() || profile.name,
      pawnId: safePawn,
    });
    showSavedFeedback('Perfil e personagem salvos!');
  };

  const handleSaveMatchSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile({
      dailyQuickMissionLimit: dailyLimit,
      soundEnabled,
      demoSpeedTimer,
    });
    showSavedFeedback('Configurações salvas!');
  };

  const handleExport = () => {
    const json = exportSaveAsJson(saveData);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aventura-entre-paginas-${profile.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    e.target.value = '';
    if (cloudUser) {
      onOpenCloudImport({ fileName: file.name, jsonText: text });
      return;
    }
    const ok = onImportSave(text);
    setImportFeedback(
      ok
        ? 'Progresso restaurado com sucesso!'
        : 'Arquivo inválido. Selecione um backup exportado deste jogo.'
    );
  };

  const downloadStoredBackupJson = (json: string, filePrefix: string) => {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filePrefix}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const readingStats = computeReadingStatistics(missionHistory);
  const completedBooksCount = books.filter(
    (b) => b.status === 'completed'
  ).length;

  const cloudLooksEmpty = Boolean(cloudUser && !hasSubstantiveProgress(saveData));
  const localCandidatesCount = cloudUser
    ? listAvailableLocalImportCandidates(cloudUser.uid).length
    : 0;
  const storedBackups = cloudUser
    ? getPreImportBackupPair(cloudUser.uid)
    : { local: null, remote: null };
  const showBackupsBar = Boolean(
    cloudUser &&
      hasPreImportBackups(cloudUser.uid) &&
      (storedBackups.local || storedBackups.remote)
  );

  const safePhotoUrl =
    cloudUser?.photoURL && cloudUser.photoURL.startsWith('https://')
      ? cloudUser.photoURL
      : null;

  const formattedLastSyncedTime = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  // Selected character appearance options (default + Premium-exclusive coin colors)
  const canCustomizeColors = canUsePawnColorCustomization(planTier);
  const selectedPawnDef = getPawnDefinition(pawnId);
  const defaultAppearance = PAWN_DEFAULT_COLOR_METADATA[pawnId];
  const pawnColorOptions = getPawnColorCatalog(pawnId);
  const equippedPawnColors = getEquippedPawnColorVariants(
    coinWallet,
    pawnId,
    planTier
  );
  const isDefaultAppearanceEquipped = equippedPawnColors.length === 0;
  const coinBalance = coinWallet?.balance ?? 0;

  const livePreviewVariants: PawnColorCosmeticId[] = (() => {
    if (previewColorVariantId === 'default') return [];
    if (!previewColorVariantId) return equippedPawnColors;
    const previewDef = pawnColorOptions.find(
      (item) => item.id === previewColorVariantId
    );
    if (!previewDef) return equippedPawnColors;
    const slot = previewDef.colorSlot ?? 'primary_color';
    const others = equippedPawnColors.filter((id) => {
      const def = pawnColorOptions.find((item) => item.id === id);
      return (def?.colorSlot ?? 'primary_color') !== slot;
    });
    return [...others, previewColorVariantId];
  })();

  const hasUnsavedIdentityChanges =
    name.trim() !== profile.name || pawnId !== profile.pawnId;

  const activeAppearanceLabel = (() => {
    if (isDefaultAppearanceEquipped) return defaultAppearance.name;
    const names = equippedPawnColors
      .map((id) => pawnColorOptions.find((opt) => opt.id === id)?.name)
      .filter(Boolean);
    return names.length > 0 ? names.join(' + ') : defaultAppearance.name;
  })();

  const hasUnsavedSettingsChanges =
    dailyLimit !== profile.dailyQuickMissionLimit ||
    soundEnabled !== profile.soundEnabled ||
    demoSpeedTimer !== profile.demoSpeedTimer;

  const isSelectedPremium = isPremiumPawnId(pawnId);

  return (
    <div className="min-h-full bg-[#FAF5E8] text-[#231B15] overflow-x-clip">
      <div className="max-w-4xl mx-auto px-3.5 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-24 sm:pb-20 lg:pb-14 space-y-4 sm:space-y-5">
        {/* Compact Editorial Top Bar + Clear Perfil / Configurações Sub-Navigation */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-[#231B15]/14">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#231B15] tracking-tight leading-tight">
              {activeSection === 'perfil' ? 'Perfil' : 'Configurações'}
            </h1>
          </div>

          <div
            role="tablist"
            aria-label="Alternar entre Perfil e Configurações"
            data-testid="profile-subnav"
            className="inline-flex items-center gap-1 p-1 rounded-xl border-2 border-[#231B15] bg-[#F2EBD9] shadow-[0_2px_0_#231B15]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeSection === 'perfil'}
              data-testid="profile-tab-perfil"
              onClick={() => setActiveSection('perfil')}
              className={`px-3 sm:px-3.5 py-1.5 min-h-[36px] rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] ${
                activeSection === 'perfil'
                  ? 'bg-[#1A4D38] text-[#FAF5E8] shadow-[0_1px_0_#231B15]'
                  : 'text-[#5C4C40] hover:text-[#231B15] hover:bg-[#FAF5E8]/70'
              }`}
            >
              <UserRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Perfil</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeSection === 'configuracoes'}
              data-testid="profile-tab-configuracoes"
              onClick={() => setActiveSection('configuracoes')}
              className={`px-3 sm:px-3.5 py-1.5 min-h-[36px] rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] ${
                activeSection === 'configuracoes'
                  ? 'bg-[#1A4D38] text-[#FAF5E8] shadow-[0_1px_0_#231B15]'
                  : 'text-[#5C4C40] hover:text-[#231B15] hover:bg-[#FAF5E8]/70'
              }`}
            >
              <Settings className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Configurações</span>
            </button>
          </div>
        </header>

        {/* ===================================================================== */}
        {/* TAB 1: PERFIL (Cabeçalho compacto + Edição de nome + 3-col Mascote & Cores) */}
        {/* ===================================================================== */}
        {activeSection === 'perfil' && (
          <div
            role="tabpanel"
            data-testid="profile-panel-perfil"
            className="space-y-4"
          >
            <CollectorFrameWrapper
              frameId={coinWallet?.equippedFrameId ?? null}
              className="collectible-card rounded-2xl parchment-surface"
            >
              <form
                onSubmit={handleSaveProfileIdentity}
                className="p-4 sm:p-6 space-y-5"
              >
                {/* Compact Identity Hero: Mascot + Quick Name Edit + Plan/Shop + Essential Metrics */}
                <div
                  data-testid="profile-hero-header"
                  className="space-y-4 pb-4 border-b border-[#231B15]/14"
                >
                  <div className="flex items-start gap-3 sm:gap-4">
                    <div
                      className={`relative w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-2xl border-2 bg-[#FAF5E8] flex items-end justify-center pb-1.5 pt-1.5 shrink-0 ${
                        isSelectedPremium
                          ? 'border-[#B47608] shadow-[0_2px_0_#9A6305]'
                          : 'border-[#1A4D38] shadow-[0_2px_0_#1A4D38]'
                      }`}
                    >
                      <MascotStickerSilhouette
                        pawnId={pawnId}
                        sizeClassName="w-[60px] h-[60px] sm:w-[68px] sm:h-[68px]"
                        filterSize="lg"
                        contourColor="#F5CE52"
                        colorVariants={livePreviewVariants}
                        accessoryId={coinWallet?.equippedAccessoryId ?? null}
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-2">
                      {/* Quick inline editable Name/Nickname */}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <div className="min-w-0 flex-1">
                          <label
                            htmlFor="profile-reader-name"
                            className="sr-only"
                          >
                            Nome do leitor
                          </label>
                          <input
                            id="profile-reader-name"
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Seu nome ou apelido"
                            maxLength={40}
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border-2 border-[#231B15]/30 focus:border-[#1A4D38] bg-[#FAF5E8] font-display text-base sm:text-lg font-extrabold text-[#231B15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38]/30 transition-colors"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            data-testid="profile-plan-badge"
                            onClick={() => onRequestPremium?.('general')}
                            className={`px-2.5 py-1 min-h-[34px] rounded-xl border-2 border-[#231B15] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                              isPremiumPlan
                                ? 'bg-[#F5CE52] text-[#231B15] shadow-[0_1.5px_0_#231B15]'
                                : 'bg-[#FAF5E8] text-[#231B15] hover:bg-[#F5CE52]/35'
                            }`}
                          >
                            <Crown
                              className={`w-3 h-3 shrink-0 ${
                                isPremiumPlan ? 'text-[#1A4D38]' : 'text-[#B47608]'
                              }`}
                              aria-hidden="true"
                            />
                            <span>
                              {isPremiumPlan
                                ? 'Plano Premium'
                                : 'Plano Free · Ver Premium'}
                            </span>
                          </button>

                          {coinWallet && onOpenCoinShop && (
                            <button
                              type="button"
                              data-testid="profile-open-coin-shop"
                              onClick={onOpenCoinShop}
                              className="px-2.5 py-1 min-h-[34px] rounded-xl border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer shadow-[0_1.5px_0_#231B15] transition-colors"
                            >
                              <CoinIcon className="w-3.5 h-3.5 shrink-0" />
                              <span>Loja</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <p
                        data-testid="profile-reader-bio"
                        className="text-xs font-medium text-[#5C4C40] leading-snug"
                      >
                        <span className="font-bold text-[#231B15]">
                          {selectedPawnDef.name}
                        </span>
                        {' · '}
                        {selectedPawnDef.archetype}
                        {' · '}
                        <span className="text-[#1A4D38] font-semibold">
                          {activeAppearanceLabel}
                          {previewColorVariantId ? ' (prévia)' : ''}
                        </span>
                        {board.lapsCompleted > 0
                          ? ` · ${board.lapsCompleted} ${
                              board.lapsCompleted === 1 ? 'volta' : 'voltas'
                            }`
                          : ''}
                        {coinWallet && coinWallet.freezeStock > 0
                          ? ` · ${coinWallet.freezeStock}/${COIN_SHOP_CONFIG.streakFreezeMaxStock} congel.`
                          : ''}
                      </p>

                      {coinWallet?.equippedAccessoryId && (
                        <div>
                          <CollectorAccessoryBadge
                            accessoryId={coinWallet.equippedAccessoryId}
                            size="sm"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Compact 4-Metric Strip (Casas, Livros concluídos, Tempo de leitura, Ofensiva — sem saldo redundante) */}
                  <div
                    data-testid="profile-metrics-strip"
                    className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                  >
                    <div className="rounded-xl border border-[#231B15]/14 bg-[#F2EBD9]/80 px-3 py-2">
                      <p className="text-[11px] font-semibold text-[#5C4C40] leading-tight">
                        Casas na trilha
                      </p>
                      <p className="font-mono text-base sm:text-lg font-extrabold text-[#231B15] tabular-nums leading-tight mt-0.5">
                        {board.totalSteps}
                      </p>
                      <p className="text-[10.5px] text-[#6B5B4E] tabular-nums">
                        Casa {board.currentTile}/160
                      </p>
                    </div>

                    <div className="rounded-xl border border-[#231B15]/14 bg-[#F2EBD9]/80 px-3 py-2">
                      <p className="text-[11px] font-semibold text-[#5C4C40] leading-tight">
                        Livros concluídos
                      </p>
                      <p className="font-mono text-base sm:text-lg font-extrabold text-[#1A4D38] tabular-nums leading-tight mt-0.5">
                        {completedBooksCount}
                      </p>
                      <p className="text-[10.5px] text-[#6B5B4E] tabular-nums">
                        {books.length} na estante
                      </p>
                    </div>

                    <div className="rounded-xl border border-[#231B15]/14 bg-[#F2EBD9]/80 px-3 py-2">
                      <p className="text-[11px] font-semibold text-[#5C4C40] leading-tight">
                        Tempo de leitura
                      </p>
                      <p className="font-mono text-base sm:text-lg font-extrabold text-[#231B15] tabular-nums leading-tight mt-0.5">
                        {readingStats.totalEffectiveMinutes} min
                      </p>
                      <p className="text-[10.5px] text-[#6B5B4E] tabular-nums">
                        {readingStats.totalCompletedSessions}{' '}
                        {readingStats.totalCompletedSessions === 1
                          ? 'sessão'
                          : 'sessões'}
                      </p>
                    </div>

                    <div className="rounded-xl border border-[#231B15]/14 bg-[#F2EBD9]/80 px-3 py-2">
                      <p className="text-[11px] font-semibold text-[#5C4C40] leading-tight">
                        Ofensiva atual
                      </p>
                      <p className="font-mono text-base sm:text-lg font-extrabold text-[#8A5A00] tabular-nums leading-tight mt-0.5">
                        {streakSummary ? `${streakSummary.currentStreak}d` : '0d'}
                      </p>
                      <p className="text-[10.5px] text-[#6B5B4E] tabular-nums">
                        Recorde {streakSummary ? `${streakSummary.longestStreak}d` : '0d'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Personagem e Aparência (grade em 3 colunas no mobile com títulos legíveis) */}
                <div
                  data-testid="profile-character-appearance"
                  className="space-y-5"
                >
                  {/* Mascote em grade 3 colunas no mobile */}
                  <div
                    data-testid="profile-mascot-selector"
                    className="space-y-2.5"
                  >
                    <div className="space-y-0.5">
                      <h2 className="font-display text-base sm:text-lg font-bold text-[#231B15] leading-tight">
                        Escolher ou mudar seu mascote
                      </h2>
                      <p className="text-xs text-[#5C4C40] leading-snug">
                        4 mascotes livres e 2 edições especiais Premium (Lobo Encadernador e Tartaruga Astrônoma).
                      </p>
                    </div>

                    <CharacterSelectionGrid
                      selectedPawnId={pawnId}
                      onSelect={setPawnId}
                      compact={true}
                      planTier={planTier}
                      onRequestPremium={onRequestPremium}
                    />
                  </div>

                  {/* Cores, Acabamento & Acessório (grade 3 colunas no mobile, sem cortar nomes) */}
                  {coinWallet && (
                    <div
                      data-testid="profile-pawn-appearance-picker"
                      data-premium-mascot={isSelectedPremium ? 'true' : 'false'}
                      className={`rounded-2xl border-2 border-[#231B15]/25 p-3.5 sm:p-4 space-y-3.5 ${
                        isSelectedPremium
                          ? 'bg-gradient-to-br from-[#FAF2DA] via-[#F2EBD9] to-[#EFE1BE]'
                          : 'bg-[#F2EBD9]/80'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                            {isSelectedPremium ? (
                              <span
                                data-testid="profile-premium-mascot-badge"
                                className="inline-flex items-center gap-1 text-[#9A6305]"
                              >
                                <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Edição Especial Premium</span>
                              </span>
                            ) : (
                              <span className="text-[#1A4D38] inline-flex items-center gap-1">
                                <Palette className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Aparência</span>
                              </span>
                            )}
                            <span aria-hidden="true" className="text-[#5C4C40]">·</span>
                            <span className="text-[#1A4D38]">
                              {activeAppearanceLabel}
                              {previewColorVariantId ? ' (prévia)' : ''}
                            </span>
                          </div>
                          <h3 className="font-display text-sm sm:text-base font-bold text-[#231B15] leading-tight">
                            Cores e acabamento de {selectedPawnDef.name}
                          </h3>
                        </div>

                        {!canCustomizeColors && (
                          <button
                            type="button"
                            data-testid="profile-colors-premium-lock-badge"
                            onClick={() => onRequestPremium?.('pawn_colors')}
                            className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#9A6305] bg-[#FAF2DA] hover:bg-[#F5CE52]/40 px-2.5 py-1 rounded-xl border border-[#B47608] cursor-pointer transition-colors whitespace-nowrap"
                          >
                            <Crown className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>Cores: Premium</span>
                          </button>
                        )}
                      </div>

                      {/* 3-Column Appearance Grid on Mobile & Desktop (zero text clipping) */}
                      <div
                        data-testid="profile-appearance-cards-grid"
                        className="grid grid-cols-3 gap-2 sm:gap-3"
                      >
                        {/* Default Original Appearance Card */}
                        <div
                          data-testid={`profile-appearance-default-${pawnId}`}
                          data-item-state={
                            isDefaultAppearanceEquipped ? 'equipped' : 'owned'
                          }
                          onMouseEnter={() => setPreviewColorVariantId('default')}
                          onMouseLeave={() => setPreviewColorVariantId(null)}
                          className={`rounded-xl border-2 p-2 sm:p-3 flex flex-col items-center justify-between gap-2 text-center transition-all ${
                            isDefaultAppearanceEquipped
                              ? 'border-[#1A4D38] bg-[#FAF5E8] shadow-[0_2px_0_#1A4D38]'
                              : 'border-[#231B15]/20 bg-[#FAF5E8]/90 hover:border-[#231B15]/45'
                          }`}
                        >
                          <div className="flex flex-col items-center gap-1.5 w-full">
                            <div
                              className={`w-11 h-11 sm:w-13 sm:h-13 rounded-xl border flex items-end justify-center pb-1 shrink-0 ${
                                isDefaultAppearanceEquipped
                                  ? 'bg-[#F2EBD9] border-[#1A4D38]/40'
                                  : 'bg-[#F2EBD9]/75 border-[#231B15]/14'
                              }`}
                            >
                              <MascotStickerSilhouette
                                pawnId={pawnId}
                                sizeClassName="w-9 h-9 sm:w-11 sm:h-11"
                                filterSize="xs"
                                contourColor={
                                  isDefaultAppearanceEquipped ? '#F5CE52' : '#FAF5E8'
                                }
                                colorVariants={[]}
                                accessoryId={null}
                              />
                            </div>
                            <div className="w-full space-y-0.5">
                              <div className="flex items-center justify-center gap-1">
                                <span
                                  aria-hidden="true"
                                  className="w-2.5 h-2.5 rounded-full border border-[#231B15] shrink-0"
                                  style={{
                                    backgroundColor: defaultAppearance.swatchHex,
                                  }}
                                />
                                <p className="text-[11px] sm:text-xs font-extrabold text-[#231B15] leading-tight break-words">
                                  {defaultAppearance.name}
                                </p>
                              </div>
                              <p className="text-[10px] sm:text-[11px] font-medium text-[#5C4C40] leading-tight">
                                {isDefaultAppearanceEquipped ? 'Em uso' : 'Padrão'}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={
                              isDefaultAppearanceEquipped || !onResetPawnColor
                            }
                            onClick={() => onResetPawnColor?.(pawnId)}
                            className={`w-full min-h-[34px] px-2 py-1 rounded-lg border-2 text-[11px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                              isDefaultAppearanceEquipped
                                ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#1A4D38] cursor-default'
                                : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15] hover:bg-[#F5CE52]/35 cursor-pointer'
                            }`}
                          >
                            {isDefaultAppearanceEquipped && (
                              <Check className="w-3 h-3 shrink-0" strokeWidth={3} />
                            )}
                            <span>
                              {isDefaultAppearanceEquipped ? 'Ativo' : 'Usar'}
                            </span>
                          </button>
                        </div>

                        {/* Selective Coin Color Variation Cards (Premium-exclusive) */}
                        {pawnColorOptions.map((item) => {
                          const variantId = item.id as PawnColorCosmeticId;
                          const owned = coinWallet.ownedCosmeticIds.includes(variantId);
                          const equipped =
                            canCustomizeColors &&
                            equippedPawnColors.includes(variantId);
                          const affordable = coinBalance >= item.cost;
                          const itemState = !canCustomizeColors
                            ? 'premium_locked'
                            : equipped
                            ? 'equipped'
                            : owned
                            ? 'owned'
                            : 'available';

                          return (
                            <div
                              key={item.id}
                              data-testid={`profile-appearance-option-${item.id}`}
                              data-item-state={itemState}
                              onMouseEnter={() => setPreviewColorVariantId(variantId)}
                              onMouseLeave={() => setPreviewColorVariantId(null)}
                              className={`rounded-xl border-2 p-2 sm:p-3 flex flex-col items-center justify-between gap-2 text-center transition-all ${
                                equipped
                                  ? 'border-[#1A4D38] bg-[#FAF5E8] shadow-[0_2px_0_#1A4D38]'
                                  : itemState === 'premium_locked'
                                  ? 'border-[#B47608]/55 bg-[#FAF2DA]/75'
                                  : owned
                                  ? 'border-[#231B15] bg-[#FAF5E8]'
                                  : 'border-[#231B15]/25 bg-[#FAF5E8]/90 hover:border-[#231B15]/50'
                              }`}
                            >
                              <div className="flex flex-col items-center gap-1.5 w-full">
                                <div
                                  className={`w-11 h-11 sm:w-13 sm:h-13 rounded-xl border flex items-end justify-center pb-1 shrink-0 ${
                                    equipped
                                      ? 'bg-[#F2EBD9] border-[#1A4D38]/40'
                                      : 'bg-[#F2EBD9]/75 border-[#231B15]/14'
                                  }`}
                                >
                                  <MascotStickerSilhouette
                                    pawnId={pawnId}
                                    sizeClassName="w-9 h-9 sm:w-11 sm:h-11"
                                    filterSize="xs"
                                    contourColor={equipped ? '#F5CE52' : '#FAF5E8'}
                                    colorVariants={[variantId]}
                                    accessoryId={null}
                                  />
                                </div>
                                <div className="w-full space-y-0.5">
                                  <div className="flex items-center justify-center gap-1">
                                    <span
                                      aria-hidden="true"
                                      className="w-2.5 h-2.5 rounded-full border border-[#231B15] shrink-0"
                                      style={{
                                        backgroundColor:
                                          item.swatchHex ?? item.accentHex,
                                      }}
                                    />
                                    <p className="text-[11px] sm:text-xs font-extrabold text-[#231B15] leading-tight break-words">
                                      {item.name}
                                    </p>
                                  </div>
                                  <p className="text-[10px] sm:text-[11px] font-medium text-[#5C4C40] tabular-nums leading-tight">
                                    {!canCustomizeColors
                                      ? 'Premium'
                                      : equipped
                                      ? 'Equipada'
                                      : owned
                                      ? 'Adquirida'
                                      : `${item.cost} moedas`}
                                  </p>
                                </div>
                              </div>

                              {!canCustomizeColors ? (
                                <button
                                  type="button"
                                  data-testid={`profile-color-premium-lock-${item.id}`}
                                  onClick={() =>
                                    onRequestPremium?.('pawn_colors', item.name)
                                  }
                                  className="w-full min-h-[34px] px-2 py-1 rounded-lg border-2 border-[#B47608] bg-[#FAF2DA] hover:bg-[#F5CE52]/40 text-[#231B15] text-[11px] font-extrabold inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
                                >
                                  <Lock
                                    className="w-3 h-3 text-[#9A6305] shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>Premium</span>
                                </button>
                              ) : owned ? (
                                <button
                                  type="button"
                                  data-testid={`profile-equip-color-${item.id}`}
                                  onClick={() => onToggleEquipCosmetic?.(item.id)}
                                  className={`w-full min-h-[34px] px-2 py-1 rounded-lg border-2 text-[11px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                                    equipped
                                      ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#1A4D38] hover:bg-[#133b2a]'
                                      : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15] hover:bg-[#F5CE52]/35'
                                  }`}
                                >
                                  {equipped && (
                                    <Check className="w-3 h-3 shrink-0" strokeWidth={3} />
                                  )}
                                  <span>{equipped ? 'Ativa' : 'Equipar'}</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  data-testid={`profile-buy-color-${item.id}`}
                                  disabled={!affordable || !onBuyCosmetic}
                                  onClick={() => onBuyCosmetic?.(item.id)}
                                  className="board-button w-full bg-[#F5CE52] text-[#231B15] min-h-[34px] px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed tabular-nums"
                                >
                                  <CoinIcon className="w-3 h-3 shrink-0" />
                                  <span>{item.cost}</span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Compact Mascot Bust Accessory Quick-Equip Row */}
                      {(() => {
                        const accessoryCatalog = getMascotAccessoryCatalog();
                        const ownedAccessories = accessoryCatalog.filter((item) =>
                          coinWallet.ownedCosmeticIds.includes(item.id)
                        );
                        const equippedAccessoryId = coinWallet.equippedAccessoryId;

                        return (
                          <div
                            data-testid="profile-accessory-picker"
                            className="pt-2.5 border-t border-[#231B15]/12 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="min-w-0 space-y-1">
                              <p className="text-[11px] font-bold text-[#231B15]">
                                Acessório no busto{' '}
                                <span className="font-semibold text-[#5C4C40] tabular-nums">
                                  · {ownedAccessories.length}/{accessoryCatalog.length}
                                </span>
                              </p>
                              {ownedAccessories.length > 0 ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {equippedAccessoryId && (
                                    <button
                                      type="button"
                                      data-testid="profile-unequip-accessory"
                                      onClick={() =>
                                        onToggleEquipCosmetic?.(equippedAccessoryId)
                                      }
                                      className="px-2.5 py-1 min-h-[32px] rounded-lg border border-[#231B15]/30 bg-[#FAF5E8] text-[11px] font-bold text-[#5C4C40] hover:border-[#231B15] hover:text-[#231B15] cursor-pointer transition-colors"
                                    >
                                      Sem acessório
                                    </button>
                                  )}
                                  {ownedAccessories.map((acc) => {
                                    const isAccEquipped =
                                      equippedAccessoryId === acc.id;
                                    return (
                                      <button
                                        key={acc.id}
                                        type="button"
                                        data-testid={`profile-equip-accessory-${acc.id}`}
                                        onClick={() =>
                                          onToggleEquipCosmetic?.(acc.id)
                                        }
                                        className={`px-2.5 py-1 min-h-[32px] rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                          isAccEquipped
                                            ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#1A4D38]'
                                            : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15]/35 hover:border-[#231B15]'
                                        }`}
                                      >
                                        <MascotAccessoryGlyph
                                          accessoryId={acc.id}
                                          className="w-3.5 h-3.5 shrink-0"
                                        />
                                        <span>{acc.name}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : (
                                <p className="text-[11px] text-[#5C4C40]">
                                  Desbloqueie acessórios na Loja de Moedas (visual).
                                </p>
                              )}
                            </div>

                            {onOpenCoinShop && (
                              <button
                                type="button"
                                onClick={onOpenCoinShop}
                                className="px-3 py-1.5 min-h-[34px] rounded-lg border border-[#231B15]/35 bg-[#FAF5E8] hover:border-[#231B15] text-[11px] font-bold text-[#1A4D38] whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer transition-colors"
                              >
                                Ver acessórios na Loja
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>

                {/* Clear, Well-Defined Save Profile Footer */}
                <div className="pt-3.5 border-t border-[#231B15]/14 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    {savedToast ? (
                      <span className="text-xs sm:text-sm font-bold text-[#1A4D38]">
                        {savedToast}
                      </span>
                    ) : hasUnsavedIdentityChanges ? (
                      <span className="text-xs font-semibold text-[#B47608]">
                        Você alterou nome ou mascote — salve para aplicar na trilha.
                      </span>
                    ) : (
                      <span className="text-xs text-[#5C4C40]">
                        Cores e acessórios são aplicados na hora.
                      </span>
                    )}
                  </div>

                  <button
                    type="submit"
                    data-testid="profile-save-identity"
                    className="board-button w-full sm:w-auto bg-[#1A4D38] text-[#FAF5E8] px-6 py-2.5 min-h-[44px] rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#F5CE52]"
                  >
                    <Save className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Salvar Perfil</span>
                  </button>
                </div>
              </form>
            </CollectorFrameWrapper>
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 2: CONFIGURAÇÕES (3 blocos enxutos: Conta e Nuvem, Jogo e Som, Backup) */}
        {/* ===================================================================== */}
        {activeSection === 'configuracoes' && (
          <div
            role="tabpanel"
            data-testid="profile-panel-configuracoes"
            className="space-y-4"
          >
            {/* Bloco 1: Conta e Nuvem */}
            <section
              data-testid="settings-group-account-cloud"
              aria-label="Conta Google e Salvamento na Nuvem"
              className="rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_3px_0_#231B15] p-4 sm:p-5 space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#231B15]/12">
                <div className="flex items-center gap-2 min-w-0">
                  <Cloud className="w-4 h-4 text-[#1A4D38] shrink-0" aria-hidden="true" />
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#231B15]">
                    Conta e Nuvem
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <CloudSyncBadge
                    status={cloudStatus}
                    errorCode={cloudDiagnostic?.firebaseCode ?? null}
                  />
                  <button
                    type="button"
                    onClick={() => onRequestPremium?.('general')}
                    className={`px-2.5 py-0.5 min-h-[28px] rounded-lg border border-[#231B15] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                      isPremiumPlan
                        ? 'bg-[#F5CE52] text-[#231B15]'
                        : 'bg-[#F2EBD9] text-[#231B15] hover:bg-[#F5CE52]/40'
                    }`}
                  >
                    <Crown
                      className={`w-3 h-3 shrink-0 ${
                        isPremiumPlan ? 'text-[#1A4D38]' : 'text-[#B47608]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>
                      {isPremiumPlan
                        ? 'Plano Premium'
                        : 'Plano Free · Ver Premium'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex items-start gap-3">
                {cloudUser && safePhotoUrl && !avatarImgError ? (
                  <img
                    src={safePhotoUrl}
                    alt={cloudUser.displayName}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarImgError(true)}
                    className="w-11 h-11 rounded-xl border-2 border-[#231B15] object-cover shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl border-2 border-[#231B15]/25 bg-[#F2EBD9] text-[#1A4D38] flex items-center justify-center shrink-0">
                    <Cloud className="w-5 h-5" aria-hidden="true" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-display text-sm sm:text-base font-bold text-[#231B15] leading-snug break-words">
                    {cloudUser ? cloudUser.displayName : 'Modo local (sem login)'}
                  </p>
                  {cloudUser ? (
                    <>
                      <p className="text-xs text-[#5C4C40] break-all sm:break-normal leading-snug">
                        {cloudUser.email || 'Conta Google conectada'}
                      </p>
                      {(cloudRevision > 0 || formattedLastSyncedTime) && (
                        <p
                          data-testid="settings-cloud-sync-meta"
                          className="text-[11px] font-medium text-[#6B5B4E] leading-snug tabular-nums"
                        >
                          {cloudRevision > 0 ? `Revisão ${cloudRevision}` : ''}
                          {cloudRevision > 0 && formattedLastSyncedTime ? ' · ' : ''}
                          {formattedLastSyncedTime
                            ? `Sincronizado às ${formattedLastSyncedTime}`
                            : ''}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-[#5C4C40] leading-relaxed">
                      Entre com sua conta Google para sincronizar estante, trilha, amigos e clubes entre dispositivos.
                    </p>
                  )}
                </div>
              </div>

              {/* Ações compactas de Conta e Sincronização */}
              <div className="flex flex-wrap items-center gap-2">
                {cloudUser ? (
                  <>
                    <button
                      type="button"
                      disabled={
                        cloudStatus === 'syncing' || cloudStatus === 'connecting'
                      }
                      onClick={onRetryCloudSync}
                      className="board-button bg-[#1A4D38] text-[#FAF5E8] px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-55"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 shrink-0 ${
                          cloudStatus === 'syncing' ? 'animate-spin' : ''
                        }`}
                        aria-hidden="true"
                      />
                      <span>
                        {cloudStatus === 'error'
                          ? 'Tentar novamente'
                          : 'Sincronizar agora'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={authBusy || cloudStatus === 'connecting'}
                      onClick={() => onOpenCloudImport()}
                      className="px-3 py-2 min-h-[38px] rounded-xl border border-[#231B15]/30 bg-[#F2EBD9] hover:border-[#231B15] text-[#231B15] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-55"
                    >
                      <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Importar progresso</span>
                    </button>

                    {cloudStatus === 'error' && (
                      <button
                        type="button"
                        onClick={onReloadFromCloud}
                        className="px-3 py-2 min-h-[38px] rounded-xl border border-[#1f56d6]/40 bg-[#FAF5E8] text-[#1f56d6] text-xs font-bold whitespace-nowrap cursor-pointer"
                      >
                        Recarregar da nuvem
                      </button>
                    )}

                    <button
                        type="button"
                        disabled={authBusy}
                        onClick={onSignOutGoogle}
                        title="Encerra a sessão Google mantendo seu save local no navegador"
                        className="px-3.5 py-2 min-h-[38px] rounded-xl border border-[#D63B27]/45 bg-[#FAF5E8] hover:bg-[#FDECE9] hover:border-[#D63B27] text-[#B83220] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-55"
                      >
                      <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Sair da conta</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={onSignInGoogle}
                      className="board-button bg-[#1A4D38] text-[#FAF5E8] px-4 py-2 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      {authBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <LogIn className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>Entrar com Google</span>
                    </button>
                    {showRedirectFallback && (
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={onSignInGoogleRedirect}
                        className="px-3.5 py-2 min-h-[42px] rounded-xl border border-[#231B15]/30 bg-[#F2EBD9] text-[#231B15] text-xs font-bold cursor-pointer"
                      >
                        Login por redirecionamento
                      </button>
                    )}
                  </>
                )}
              </div>

              {cloudUser &&
                (cloudLooksEmpty ||
                  (!cloudMigratedFromLocal && localCandidatesCount > 0)) && (
                  <div className="p-3 rounded-xl border border-[#1A4D38]/35 bg-[#F2EBD9] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="text-xs text-[#231B15] leading-relaxed">
                      {cloudLooksEmpty ? (
                        <>
                          <strong>Conta Google sem progresso ainda.</strong>{' '}
                          {localCandidatesCount > 0
                            ? `Encontramos ${localCandidatesCount} salvamento(s) local(is) prontos para importação.`
                            : 'Você pode importar um backup local ou arquivo JSON.'}
                        </>
                      ) : (
                        <>
                          <strong>Progresso local detectado:</strong> você pode conferir e mesclar com segurança.
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => onOpenCloudImport()}
                      className="board-button bg-[#1A4D38] text-[#FAF5E8] px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-bold shrink-0 cursor-pointer"
                    >
                      Conferir e importar
                    </button>
                  </div>
                )}

              {showBackupsBar && (
                <div className="p-3 rounded-xl border border-[#231B15]/20 bg-[#F2EBD9]/75 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C4C40]">
                  <span className="font-semibold text-[#231B15]">
                    Backups pré-importação salvos neste navegador:
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    {storedBackups.local && (
                      <button
                        type="button"
                        onClick={() =>
                          downloadStoredBackupJson(
                            storedBackups.local!.json,
                            'lendora-backup-pre-importacao-local'
                          )
                        }
                        className="inline-flex items-center gap-1 font-bold text-[#1A4D38] hover:underline cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Backup local</span>
                      </button>
                    )}
                    {storedBackups.remote && (
                      <button
                        type="button"
                        onClick={() =>
                          downloadStoredBackupJson(
                            storedBackups.remote!.json,
                            'lendora-backup-pre-importacao-nuvem'
                          )
                        }
                        className="inline-flex items-center gap-1 font-bold text-[#1A4D38] hover:underline cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Backup nuvem anterior</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {cloudError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl border-2 border-[#d63628] bg-[#fee2e2] text-xs font-bold text-[#991b1b]"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span>{cloudError}</span>
                    {showRedirectFallback && !cloudUser && (
                      <button
                        type="button"
                        onClick={onSignInGoogleRedirect}
                        className="underline whitespace-nowrap text-left sm:text-right cursor-pointer"
                      >
                        Tentar por redirecionamento
                      </button>
                    )}
                  </div>
                  {cloudDiagnostic && (
                    <CloudDiagnosticPanel diagnostic={cloudDiagnostic} />
                  )}
                </div>
              )}

              <div className="pt-2.5 border-t border-[#231B15]/12 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C4C40]">
                <span>Lendora · Versão Beta · Privacidade opt-in nos Clubes</span>
                <button
                  type="button"
                  data-testid="settings-privacy-beta-button"
                  onClick={() => setShowPrivacyBetaModal(true)}
                  className="min-h-[34px] px-1.5 inline-flex items-center gap-1.5 font-semibold text-[#231B15] underline underline-offset-4 decoration-[#231B15]/40 hover:text-[#1A4D38] hover:decoration-[#1A4D38] cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] rounded"
                >
                  <ShieldCheck
                    className="w-3.5 h-3.5 text-[#1A4D38] shrink-0"
                    aria-hidden="true"
                  />
                  <span>Privacidade &amp; Beta</span>
                </button>
              </div>
            </section>

            <PWAInstallButton />

            {/* Bloco 2: Jogo e Som */}
            <form
              data-testid="settings-group-game-sound"
              onSubmit={handleSaveMatchSettings}
              className="rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_3px_0_#231B15] p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center gap-2 pb-2.5 border-b border-[#231B15]/12">
                <Sliders className="w-4 h-4 text-[#1A4D38] shrink-0" aria-hidden="true" />
                <h2 className="font-display text-base sm:text-lg font-bold text-[#231B15]">
                  Jogo e Som
                </h2>
              </div>

              <div className="divide-y divide-[#231B15]/12">
                {/* Limite diário */}
                <div className="py-2.5 first:pt-0 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <label
                      htmlFor="daily-limit-input"
                      className="block text-xs sm:text-[13px] font-bold text-[#231B15] leading-snug"
                    >
                      Limite diário de missões rápidas
                    </label>
                    <p className="text-[11px] text-[#5C4C40] leading-snug mt-0.5 tabular-nums">
                      Roleta e Leitura Livre · hoje: {dailyProgress.rewardedQuickMissionsCount} usadas
                    </p>
                  </div>
                  <input
                    id="daily-limit-input"
                    type="number"
                    min={GAME_CONFIG.minDailyQuickMissionLimit}
                    max={GAME_CONFIG.maxDailyQuickMissionLimit}
                    value={dailyLimit}
                    onChange={(e) =>
                      setDailyLimit(
                        Math.min(
                          GAME_CONFIG.maxDailyQuickMissionLimit,
                          Math.max(
                            GAME_CONFIG.minDailyQuickMissionLimit,
                            parseInt(e.target.value, 10) || 2
                          )
                        )
                      )
                    }
                    className="w-20 min-h-[38px] px-2.5 py-1.5 rounded-xl border-2 border-[#231B15]/35 focus:border-[#1A4D38] bg-[#F2EBD9]/60 font-mono text-sm font-bold text-center tabular-nums shrink-0"
                  />
                </div>

                {/* Som */}
                <label className="py-2.5 flex items-center justify-between gap-3 cursor-pointer">
                  <span className="flex items-center gap-2 text-xs sm:text-[13px] font-bold text-[#231B15]">
                    {soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-[#1A4D38] shrink-0" aria-hidden="true" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-[#5C4C40] shrink-0" aria-hidden="true" />
                    )}
                    <span>Efeitos sonoros do tabuleiro</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={soundEnabled}
                    onChange={(e) => setSoundEnabled(e.target.checked)}
                    className="w-5 h-5 accent-[#1A4D38] shrink-0 cursor-pointer"
                  />
                </label>

                {/* Modo Demonstração */}
                <div className="py-2.5 last:pb-0 space-y-2">
                  <label
                    className={`flex items-center justify-between gap-3 ${
                      hasActiveMission
                        ? 'opacity-60 cursor-not-allowed'
                        : 'cursor-pointer'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-[13px] font-bold text-[#231B15] leading-snug">
                        Modo Demonstração
                      </p>
                      <p className="text-[11px] text-[#5C4C40] leading-snug mt-0.5">
                        Timers em segundos em vez de minutos (sem contar moedas nem troféus).
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      disabled={hasActiveMission}
                      checked={demoSpeedTimer}
                      onChange={(e) => setDemoSpeedTimer(e.target.checked)}
                      className="w-5 h-5 accent-[#1A4D38] shrink-0 cursor-pointer"
                    />
                  </label>

                  {hasActiveMission && (
                    <p className="text-[11px] font-semibold text-[#B83220]">
                      Finalize ou abandone a sessão atual para alterar o Modo Demonstração.
                    </p>
                  )}

                  {(profile.demoSpeedTimer || hasPreDemoBackup) && (
                    <div className="p-2.5 rounded-xl border border-[#231B15]/25 bg-[#F2EBD9] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#231B15]">
                        {profile.demoSpeedTimer
                          ? 'Modo Demonstração ativo: não consome cota diária nem libera moedas.'
                          : 'Backup pré-demo disponível para restauração.'}
                      </span>
                      {hasPreDemoBackup && (
                        <button
                          type="button"
                          onClick={onRestorePreDemo}
                          className="px-2.5 py-1.5 min-h-[34px] rounded-lg border border-[#231B15] bg-[#FAF5E8] text-[11px] font-bold text-[#1A4D38] inline-flex items-center gap-1 cursor-pointer hover:bg-[#F5CE52]"
                        >
                          <History className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>Restaurar progresso pré-demo</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-[#231B15]/12 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  {savedToast ? (
                    <span className="text-xs sm:text-sm font-bold text-[#1A4D38]">
                      {savedToast}
                    </span>
                  ) : hasUnsavedSettingsChanges ? (
                    <span className="text-xs font-semibold text-[#B47608]">
                      Salve para aplicar as novas preferências.
                    </span>
                  ) : (
                    <span className="text-xs text-[#5C4C40]">
                      Alterações entram em vigor ao salvar.
                    </span>
                  )}
                </div>

                <button
                  type="submit"
                  data-testid="profile-save-settings"
                  className="board-button w-full sm:w-auto bg-[#1A4D38] text-[#FAF5E8] px-5 py-2 min-h-[42px] rounded-xl font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#F5CE52]"
                >
                  <Save className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Salvar Configurações</span>
                </button>
              </div>
            </form>

            {/* Bloco 3: Cópia de Segurança e Reinício */}
            <section
              data-testid="settings-group-backup-reset"
              className="rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_3px_0_#231B15] p-4 sm:p-5 space-y-3"
            >
              <div className="space-y-0.5 pb-2 border-b border-[#231B15]/12">
                <h2 className="font-display text-base sm:text-lg font-bold text-[#231B15]">
                  Cópia de Segurança e Reinício
                </h2>
                <p className="text-xs text-[#5C4C40] leading-snug">
                  Exporte ou importe seu progresso em JSON, ou recomece uma nova aventura do zero.
                </p>
                {importFeedback && (
                  <p className="text-xs font-bold text-[#1A4D38] pt-1">
                    {importFeedback}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExport}
                  className="px-3.5 py-2 min-h-[40px] rounded-xl border border-[#231B15]/30 bg-[#F2EBD9] hover:border-[#231B15] text-[#231B15] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Exportar JSON</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 min-h-[40px] rounded-xl border border-[#231B15]/30 bg-[#F2EBD9] hover:border-[#231B15] text-[#231B15] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Importar JSON</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="board-button bg-[#D63B27] text-[#FAF5E8] px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer sm:ml-auto"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Reiniciar Aventura</span>
                </button>
              </div>
            </section>
          </div>
        )}

        {/* Confirm Reset Modal */}
        {confirmReset && (
          <div
            className="fixed inset-0 z-50 bg-[#231915]/60 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="collectible-card rounded-2xl max-w-md w-full p-5 sm:p-6 parchment-surface space-y-4">
              <h2 className="font-display text-xl font-bold text-[#231B15]">
                Reiniciar toda a aventura?
              </h2>
              <p className="text-sm text-[#554238]">
                Isso apagará seu peão atual, livros cadastrados, cartela de bingo e troféus desbloqueados neste navegador. Recomendamos exportar um backup JSON antes.
              </p>
              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="board-button bg-[#F2EBD9] text-[#231B15] px-4 py-2 min-h-[42px] rounded-xl text-sm font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    onResetAdventure();
                  }}
                  className="board-button bg-[#D63B27] text-[#FAF5E8] px-4 py-2 min-h-[42px] rounded-xl text-sm font-bold cursor-pointer"
                >
                  Sim, reiniciar
                </button>
              </div>
            </div>
          </div>
        )}

        <PrivacyBetaModal
          isOpen={showPrivacyBetaModal}
          onClose={() => setShowPrivacyBetaModal(false)}
        />
      </div>
    </div>
  );
};
