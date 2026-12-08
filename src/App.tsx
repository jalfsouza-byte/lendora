import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Grid2x2,
  Play,
  RotateCw,
  ScrollText,
  Sparkles,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import { FREE_READING_MILESTONES, GAME_CONFIG } from '@/src/config/gameConfig';
import {
  abandonActiveMission,
  acceptEpicMission,
  addBook,
  addStandaloneReward,
  applyPostMissionBookPage,
  assignBookToActiveMission,
  claimClubCommonBookChallengeReward,
  claimClubWeeklyChallengeReward,
  completeActiveMissionWithReceipt,
  completeBookWithDetails,
  completeEpicMission,
  completeOnboarding,
  computeMissionElapsedMs,
  deleteBook,
  discardEpicMission,
  discardReadyMission,
  dismissBoardEvent,
  dismissPendingChallengeOffer,
  drawEpicMission,
  evaluateEpicEligibility,
  evaluateFreeReadingProgress,
  getMissionRemainingMs,
  getMissionTargetMs,
  getVisualTargetForBoard,
  grantBoardReward,
  hasClaimedClubCommonBookChallengeReward,
  hasClaimedClubWeeklyChallengeReward,
  hasUnmergedLocalProgress,
  ignoreChallengeOffer,
  isFreeReadingMission,
  isReadingModeLocked,
  linkBookToEpicMission,
  markBingoCell,
  mergeLocalAndCloudSaves,
  normalizeDailyProgress,
  pauseActiveMission,
  recordMissionClockAnomaly,
  saveChallengeOfferForLater,
  spinMissionRoulette,
  startFreeReadingSession,
  startNewBingoRound,
  startOrResumeMission,
  toggleClaimPersonalReward,
  updateBook,
  updatePlayerProfile,
} from '@/src/engine/gameEngine';
import {
  clearGameSave,
  DEFAULT_PLAYER_ID,
  getActivePlayerId,
  getPersistedPlayerTimeZone,
  hasPendingCloudSyncFlag,
  hasPreDemoBackup,
  loadCachedPlanEntitlement,
  loadCoinWallet,
  loadExistingLocalSave,
  loadGameSave,
  parseImportedSave,
  restorePreDemoBackup,
  saveCachedPlanEntitlement,
  saveCoinWallet,
  saveGameData,
  savePreDemoBackup,
  setActivePlayerId,
  setPendingCloudSyncFlag,
  syncArchivedReadingSessions,
} from '@/src/storage/persistence';
import {
  computeReadingStreak,
  formatDateKeyPtBr,
  type ArchivedReadingSession,
} from '@/src/engine/readingStreak';
import {
  applyPreLoginReadingDraftToSave,
  clearPreLoginReadingDraft,
  loadPreLoginReadingDraft,
} from '@/src/engine/preLoginReadingDraft';
import {
  COIN_REWARDS_CONFIG,
  COIN_SHOP_CONFIG,
  acceptChallengeChest,
  claimChallengeChestReward,
  consumeNextSessionBoostForMission,
  evaluateStreakRescueEligibility,
  getCosmeticDefinition,
  getEquippedAccessoryForPlan,
  getEquippedPawnColorVariants,
  getProtectedStreakDateKeys,
  PAWN_DEFAULT_COLOR_METADATA,
  purchaseCoinCosmetic,
  purchaseNextSessionBoost,
  purchaseRouletteReroll,
  purchaseStreakFreeze,
  purchaseStreakRescue24h,
  reconcileCoinWalletWithSave,
  reconcileFriendReferralMilestones,
  resetPawnDefaultColor,
  skipChallengeChest,
  toggleEquipCoinCosmetic,
} from '@/src/engine/coinEconomy';
import {
  addBookReadingNote,
  createShelfCollection,
  deleteBookReadingNote,
  deleteShelfCollection,
  loadLibraryExtras,
  pruneRemovedBookFromExtras,
  renameShelfCollection,
  saveLibraryExtras,
  toggleBookInCollection,
  updateBookReadingNote,
  type LibraryPremiumExtrasState,
  type ReadingNoteKind,
} from '@/src/engine/libraryPremiumExtras';
import { getChallengeChestById } from '@/src/config/gameConfig';
import type { CoinCosmeticId, CoinWalletState } from '@/src/types/coins';
import {
  buildClubChallengeContributionMap,
  computeClubCommonBookProgress,
  computeClubWeeklyChallenge,
} from '@/src/components/club/clubChallengeHelpers';
import {
  auth,
  extractCloudDiagnostic,
  formatCloudErrorForUser,
} from '@/src/firebase/firebase';
import type { CloudSyncDiagnosticReport } from '@/src/firebase/cloudSyncDiagnostics';
import {
  bootstrapUserCloudSession,
  completeGoogleRedirectIfPending,
  confirmUseCloudOnly,
  ensureAutoOnboardedGoogleSave,
  fetchLatestUserCloudSave,
  getCloudSyncStateKey,
  importSaveIntoCloudAccount,
  mergeLocalSaveIntoCloud,
  signInWithGooglePopup,
  signInWithGoogleRedirect,
  signOutFromGoogle,
  subscribeToAuthChanges,
  subscribeToUserCloudSave,
  syncSaveToCloud,
  type CloudAuthError,
} from '@/src/firebase/cloudSync';
import type { LocalImportCandidate } from '@/src/firebase/cloudImport';
import type {
  ActiveMission,
  AdventureLogEntry,
  BookCompletionCelebration,
  BookFormat,
  BookStatus,
  CloudAuthUser,
  CloudLocalConflict,
  CloudSyncStatus,
  EpicMode,
  EpicValidationInput,
  GameSaveData,
  MissionCompletionReceipt,
  PawnId,
  ScreenId,
} from '@/src/types/game';
import {
  canUsePawnColorCustomization,
  canUsePremiumAccessories,
  canUseReadingNotes,
  canUseShelfCollections,
  canUserUseMultiClub,
  createDefaultFreeEntitlement,
  isPawnUnlockedForPlan,
  resolveUserPlanEntitlement,
  sanitizePawnIdForPlan,
  type PremiumFeatureKey,
  type UserPlanEntitlement,
} from '@/src/types/plan';
import { fetchUserPlanEntitlement } from '@/src/firebase/planService';
import { soundFX } from '@/src/utils/sound';
import {
  applyThemeToDocument,
  resolveInitialTheme,
  saveThemePreference,
  toggleThemeMode,
  type ThemeMode,
} from '@/src/utils/theme';
import { TopNav } from '@/src/components/TopNav';
import { DesktopSidebarNav } from '@/src/components/DesktopSidebarNav';
import { OnboardingView } from '@/src/components/OnboardingView';
import { PremiumFeatureModal } from '@/src/components/PremiumFeatureModal';
import { CoinShopModal } from '@/src/components/coins/CoinShopModal';
import {
  MascotColorProvider,
  resolveMascotImageSrc,
} from '@/src/components/CharacterMascots';
import {
  applyDynamicFavicon,
  deriveMascotMood,
} from '@/src/components/mascotExpressionHelpers';
import {
  getCachedRecoloredMascotSrc,
  preloadRecoloredMascot,
} from '@/src/components/mascotColorRecolor';
import {
  JourneyView,
  type JourneyFocusRequest,
} from '@/src/components/JourneyView';
import { JourneySidePanel } from '@/src/components/JourneySidePanel';
import { ReadingModeView } from '@/src/components/ReadingModeView';
import { MobileBottomNav } from '@/src/components/MobileBottomNav';
import {
  ChallengesHubView,
  type ChallengesTab,
} from '@/src/components/ChallengesHubView';
import {
  clearInviteParamFromCurrentUrl,
  clearPendingClubInvite,
  getPendingClubInvite,
  readInviteTokenFromCurrentUrl,
  savePendingClubInvite,
} from '@/src/firebase/clubInviteStorage';
import { FriendsView } from '@/src/components/FriendsView';
import {
  DEFAULT_FRIEND_PRIVACY_SETTINGS,
  type FriendPrivacySettings,
  type FriendRequest,
  type FriendSharedProgress,
  type Friendship,
  type ReaderDirectoryEntry,
  type SocialReaction,
} from '@/src/types/friends';
import {
  computeMarkAllReactionsSeenMs,
  filterUnreadSocialReactions,
  generateDeterministicFriendCode,
  groupReceivedBookReactionsByBookId,
} from '@/src/firebase/friendsHelpers';
import {
  buildReferralInviteUrl,
  buildReferralShareMessage,
  clearPendingReferralCode,
  extractReferralCodeFromUrl,
  FRIEND_REFERRAL_URL_PARAM,
  loadLocalReferralLinkStatus,
  loadPendingReferralCode,
  resolveSafePrefillReferralCode,
  savePendingReferralCode,
} from '@/src/firebase/referralHelpers';
import {
  checkQualifiedFriendReferralsOnDemand,
  markOwnReferralQualifiedIfEligible,
  registerFriendReferralByCode,
} from '@/src/firebase/referralService';
import {
  extractFriendCodeFromInput,
  fetchFriendsSharedProgress,
  fetchOwnReaderDirectory,
  FRIEND_CODE_PARAM,
  friendProgressToJourneyMarker,
  getCounterpartFromFriendship,
  subscribeOwnFriendRequests,
  subscribeOwnFriendships,
  subscribeOwnSocialReactions,
  fetchOwnSocialReactionsState,
  saveOwnSocialReactionsState,
  syncOwnFriendSharedBooks,
  syncOwnFriendSharedProgress,
  syncOwnReaderDirectory,
} from '@/src/firebase/friendsService';
import {
  formatClubErrorForUser,
  reconcileMultiClubMembership,
  subscribeToClub,
  subscribeToClubMembers,
  subscribeToUserActiveClubs,
  subscribeToUserClubMembership,
  switchSelectedActiveClub,
  updateOwnMemberProfile,
} from '@/src/firebase/clubService';
import {
  buildClubExplorerMarkers,
  buildSharedProgressSnapshotFromSave,
  clearPendingClubProgressSync,
  getSharedProgressFingerprint,
  loadPendingClubProgressSync,
  publishOwnClubProgress,
  savePendingClubProgressSync,
  subscribeToSharedClubProgress,
} from '@/src/firebase/clubProgressService';
import {
  buildSharedRankingSnapshotFromSave,
  clearPendingClubRankingSync,
  getSharedRankingFingerprint,
  loadPendingClubRankingSync,
  publishOwnClubRanking,
  savePendingClubRankingSync,
  subscribeToSharedClubRankings,
} from '@/src/firebase/clubRankingService';
import {
  addClubCommonBookSuggestion,
  buildDesiredSharedBookProjections,
  clearClubCommonBookAsFounder,
  computeSharedBooksSyncDiff,
  deleteClubCommonBookSuggestion,
  extractClubCommonBookFromSharedDocs,
  extractClubCommonBookSuggestionsFromSharedDocs,
  getSharedBookFingerprint,
  setClubCommonBookAsFounder,
  subscribeToClubSharedBooks,
  summarizeClubBookReactionsByBookId,
  syncOwnSharedBooksToClub,
  toggleClubBookReaction,
} from '@/src/firebase/clubSharedBooksService';
import {
  buildSentTodayRecipientMap,
  dismissClubNudges,
  filterActiveIncomingNudges,
  loadLocalDismissedNudgeKeys,
  sendClubNudge,
  subscribeToClubNudges,
} from '@/src/firebase/clubNudgesService';
import { loadTodayNudgedUids } from '@/src/components/club/clubChallengeHelpers';
import {
  isMultiClubCreator,
  type AdventureClub,
  type ClubBookReactionType,
  type ClubCommonBook,
  type ClubCommonBookInput,
  type ClubCommonBookSuggestion,
  type ClubCommonBookSuggestionInput,
  type ClubMember,
  type ClubMemberProgress,
  type ClubMemberRankingSummary,
  type ClubNudge,
  type ClubProgressSyncStatus,
  type ClubRankingSyncStatus,
  type ClubSharedBook,
  type ClubSharedBooksSyncStatus,
  type SharedProgressSnapshot,
  type SharedRankingSnapshot,
  type UserClubMembership,
} from '@/src/types/club';
import { ClubView, type ClubSectionRequest } from '@/src/components/ClubView';
import { ClubNudgeBanner } from '@/src/components/club/ClubNudgeBanner';
import {
  isSecondaryAdventureScreen,
  resolveReturnNavigation,
} from '@/src/components/club/clubNavigationHelpers';
import { RouletteWheel } from '@/src/components/RouletteWheel';
import {
  formatClockMs,
  formatStopwatchMs,
  TimerView,
} from '@/src/components/TimerView';
import { LibraryView } from '@/src/components/LibraryView';
import { BingoView } from '@/src/components/BingoView';
import { TrophiesView } from '@/src/components/TrophiesView';
import { ProfileView } from '@/src/components/ProfileView';
import { MissionCompleteModal } from '@/src/components/MissionCompleteModal';
import { BookCelebrationModal } from '@/src/components/BookCelebrationModal';
import { HabitCelebrationModal } from '@/src/components/trophies/HabitCelebrationModal';
import {
  detectNewCelebrationsForTransition,
  loadSeenCelebrationKeys,
  markCelebrationKeysSeen,
  seedSeenCelebrationsFromSave,
  type CelebrationEvent,
} from '@/src/components/trophies/celebrationEngine';
import { getTrophyVisualTheme } from '@/src/components/trophies/trophyProgress';
import {
  CloudConflictModal,
  CloudImportModal,
} from '@/src/components/CloudSyncModals';
import {
  pickDefaultBookIdForSession,
  resolveReadButtonDestination,
} from '@/src/components/reading/readingHubHelpers';
import { ReadingBookSelector } from '@/src/components/reading/ReadingBookSelector';

function getChronicleCategoryMeta(kind: AdventureLogEntry['kind']) {
  switch (kind) {
    case 'mission':
      return { label: 'Sessão', bg: '#1f56d6', fg: '#fdf9ef', Icon: Clock };
    case 'book':
      return { label: 'Livro', bg: '#187a4e', fg: '#fdf9ef', Icon: BookOpen };
    case 'epic':
      return { label: 'Épica', bg: '#d63628', fg: '#fdf9ef', Icon: Sparkles };
    case 'bingo':
      return { label: 'Bingo', bg: '#e5a00d', fg: '#231915', Icon: Grid2x2 };
    case 'trophy':
      return { label: 'Troféu', bg: '#b45309', fg: '#fdf9ef', Icon: Trophy };
    default:
      return {
        label: 'Tabuleiro',
        bg: '#4338ca',
        fg: '#fdf9ef',
        Icon: Compass,
      };
  }
}

function getNewlyEligiblePrompts(
  prevState: GameSaveData,
  nextState: GameSaveData
): string[] {
  const prevEligibleIds = new Set(
    prevState.bingo.cells
      .filter((c) => c.eligible && !c.marked)
      .map((c) => c.id)
  );
  return nextState.bingo.cells
    .filter((c) => c.eligible && !c.marked && !prevEligibleIds.has(c.id))
    .map((c) => c.prompt);
}

import {
  flushPendingCoinWalletSync,
  pullAndMergeCoinWalletFromCloud,
  pushCoinWalletToCloud,
} from './firebase/coinWalletSync';
import {
  flushPendingLibraryExtrasSync,
  pullAndMergeLibraryExtrasFromCloud,
  pushLibraryExtrasToCloud,
} from './firebase/libraryExtrasSync';

export default function App() {
  const [saveData, setSaveData] = useState<GameSaveData>(() => loadGameSave());
  const saveRef = useRef<GameSaveData>(saveData);
  saveRef.current = saveData;

  const [coinWallet, setCoinWallet] = useState<CoinWalletState>(() =>
    loadCoinWallet(saveData.profile.id)
  );
  const coinWalletRef = useRef<CoinWalletState>(coinWallet);
  coinWalletRef.current = coinWallet;
  const [coinShopOpen, setCoinShopOpen] = useState(false);

  const commitCoinWallet = useCallback((nextWallet: CoinWalletState) => {
    const persisted = saveCoinWallet(nextWallet, nextWallet.playerId);
    coinWalletRef.current = persisted;
    setCoinWallet(persisted);
    const authUid = auth.currentUser?.uid;
    if (authUid && auth.currentUser?.emailVerified && persisted.playerId === authUid) {
      void pushCoinWalletToCloud(authUid, persisted).catch(() => {});
    }
    return persisted;
  }, []);

  const [planEntitlement, setPlanEntitlement] = useState<UserPlanEntitlement>(
    () => loadCachedPlanEntitlement(saveData.profile.id)
  );
  const [planEntitlementResolvedForUid, setPlanEntitlementResolvedForUid] =
    useState<string | null>(() =>
      saveData.profile.id && isMultiClubCreator(saveData.profile.id)
        ? saveData.profile.id
        : null
    );
  const planTierRef = useRef(planEntitlement.tier);
  planTierRef.current = planEntitlement.tier;

  // Pre-warm the persistent recolor cache for the active mascot's equipped color immediately
  const shareCardPawnId = useMemo(
    () => sanitizePawnIdForPlan(saveData.profile.pawnId, planEntitlement.tier),
    [saveData.profile.pawnId, planEntitlement.tier]
  );

  const shareCardPawnImageSrc = useMemo(() => {
    const baseSrc = resolveMascotImageSrc(shareCardPawnId);
    const activeColors = getEquippedPawnColorVariants(
      coinWallet,
      shareCardPawnId,
      planEntitlement.tier
    );
    if (activeColors.length === 0) {
      return baseSrc;
    }
    return (
      getCachedRecoloredMascotSrc(baseSrc, shareCardPawnId, activeColors) ??
      baseSrc
    );
  }, [shareCardPawnId, coinWallet, planEntitlement.tier]);

  useEffect(() => {
    const safePawn = sanitizePawnIdForPlan(
      saveData.profile.pawnId,
      planEntitlement.tier
    );
    const activeColors = getEquippedPawnColorVariants(
      coinWallet,
      safePawn,
      planEntitlement.tier
    );
    if (activeColors.length > 0) {
      preloadRecoloredMascot(
        resolveMascotImageSrc(safePawn),
        safePawn,
        activeColors
      );
    }
  }, [saveData.profile.pawnId, planEntitlement.tier, coinWallet]);

  const [premiumModalState, setPremiumModalState] = useState<{
    open: boolean;
    feature: PremiumFeatureKey;
    contextLabel: string | null;
  }>({
    open: false,
    feature: 'general',
    contextLabel: null,
  });

  const handleOpenPremiumModal = useCallback(
    (feature: PremiumFeatureKey = 'general', contextLabel?: string) => {
      setPremiumModalState({
        open: true,
        feature,
        contextLabel: contextLabel ?? null,
      });
    },
    []
  );

  const handleClosePremiumModal = useCallback(() => {
    setPremiumModalState((prev) => ({ ...prev, open: false }));
  }, []);

  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(
    () => {
      const fromUrl = readInviteTokenFromCurrentUrl();
      if (fromUrl) {
        savePendingClubInvite(fromUrl);
        clearInviteParamFromCurrentUrl();
        return fromUrl;
      }
      return getPendingClubInvite();
    }
  );
  const autoOpenedInviteRef = useRef<string | null>(null);

  const [pendingFriendCode, setPendingFriendCode] = useState<string | null>(
    () => {
      if (typeof window === 'undefined') return null;
      try {
        const url = new URL(window.location.href);
        const raw = url.searchParams.get(FRIEND_CODE_PARAM);
        if (!raw) return null;
        const parsed = extractFriendCodeFromInput(raw);
        url.searchParams.delete(FRIEND_CODE_PARAM);
        window.history.replaceState(
          {},
          '',
          `${url.pathname}${url.search}${url.hash}`
        );
        return parsed;
      } catch {
        return null;
      }
    }
  );

  const [pendingReferralCode, setPendingReferralCode] = useState<string | null>(
    () => {
      if (typeof window === 'undefined') return null;
      try {
        const fromUrl = extractReferralCodeFromUrl(window.location.href);
        if (fromUrl) {
          savePendingReferralCode(fromUrl);
          const url = new URL(window.location.href);
          url.searchParams.delete(FRIEND_REFERRAL_URL_PARAM);
          url.searchParams.delete('referralCode');
          window.history.replaceState(
            {},
            '',
            `${url.pathname}${url.search}${url.hash}`
          );
          return fromUrl;
        }
        return loadPendingReferralCode();
      } catch {
        return loadPendingReferralCode();
      }
    }
  );
  const [referralCheckBusy, setReferralCheckBusy] = useState(false);
  const [referralLinkBusy, setReferralLinkBusy] = useState(false);
  const [referralStatusSummary, setReferralStatusSummary] = useState<{
    qualifiedCount: number;
    pendingCount: number;
    checkedAtIso: string;
  } | null>(null);
  const [ownReferralLink, setOwnReferralLink] = useState<{
    referralCode: string;
    status: 'linked' | 'qualified';
  } | null>(null);

  const [friendDirectoryEntry, setFriendDirectoryEntry] =
    useState<ReaderDirectoryEntry | null>(null);
  const [friendPrivacySettings, setFriendPrivacySettings] =
    useState<FriendPrivacySettings>(DEFAULT_FRIEND_PRIVACY_SETTINGS);
  const [friendDirectoryLoadedForUid, setFriendDirectoryLoadedForUid] =
    useState<string | null>(null);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [friendsProgressByUid, setFriendsProgressByUid] = useState<
    Record<string, FriendSharedProgress>
  >({});
  const [ownSocialReactions, setOwnSocialReactions] = useState<SocialReaction[]>(
    []
  );
  const [socialReactionsLastSeenMs, setSocialReactionsLastSeenMs] =
    useState<number>(0);
  const [dismissedSocialReactionIds, setDismissedSocialReactionIds] = useState<
    string[]
  >([]);
  const [pendingOpenLibraryBookId, setPendingOpenLibraryBookId] = useState<
    string | null
  >(null);
  const lastFriendProgressFingerprintRef = useRef<string | null>(null);
  const lastFriendBooksFingerprintRef = useRef<string | null>(null);

  const [currentScreen, setCurrentScreen] = useState<ScreenId>(() => {
    if (pendingInviteToken && !isReadingModeLocked(saveData)) return 'club';
    if (pendingFriendCode && !isReadingModeLocked(saveData)) return 'friends';
    if (saveData.activeMission && saveData.activeMission.status !== 'running') {
      return 'timer';
    }
    return 'board';
  });
  const [challengesTab, setChallengesTab] = useState<ChallengesTab>('bingo');
  const [returnScreen, setReturnScreen] = useState<ScreenId | null>(null);
  const [showEntryGate, setShowEntryGate] = useState(false);
  const [explicitGoogleSetup, setExplicitGoogleSetup] = useState(false);
  const explicitGoogleSetupRef = useRef(false);
  const currentScreenRef = useRef<ScreenId>(currentScreen);
  currentScreenRef.current = currentScreen;
  const [clubSectionRequest, setClubSectionRequest] =
    useState<ClubSectionRequest | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const skipNextScrollResetRef = useRef(false);
  const [rouletteModalOpen, setRouletteModalOpen] = useState(false);
  const [freeReadingModalOpen, setFreeReadingModalOpen] = useState(false);
  const [freeReadingBookId, setFreeReadingBookId] = useState<string>('');
  const [freeReadingMilestonesOpen, setFreeReadingMilestonesOpen] =
    useState(false);
  const [chronicleModalOpen, setChronicleModalOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [archivedReadingSessions, setArchivedReadingSessions] = useState<
    ArchivedReadingSession[]
  >(() =>
    syncArchivedReadingSessions(
      saveData.profile.id,
      saveData.missionHistory,
      getPersistedPlayerTimeZone(saveData.profile.id)
    )
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [timerBellPlayedForId, setTimerBellPlayedForId] = useState<string | null>(
    null
  );
  const lastFreeReadingMilestoneRef = useRef<{
    missionId: string;
    minutes: number;
  } | null>(null);
  const lastVisibleTickRef = useRef<{
    missionId: string;
    wallMs: number;
    monoMs: number;
  } | null>(null);
  const [missionReceipt, setMissionReceipt] =
    useState<MissionCompletionReceipt | null>(null);
  const [bookCelebration, setBookCelebration] =
    useState<BookCompletionCelebration | null>(null);
  const [celebrationQueue, setCelebrationQueue] = useState<CelebrationEvent[]>([]);
  const [replayCelebration, setReplayCelebration] =
    useState<CelebrationEvent | null>(null);
  const archivedReadingSessionsRef = useRef<ArchivedReadingSession[]>(
    archivedReadingSessions
  );
  archivedReadingSessionsRef.current = archivedReadingSessions;
  const [settledBoard, setSettledBoard] = useState<{
    steps: number;
    tile: number;
  }>(() => ({
    steps: saveData.board.totalSteps,
    tile: getVisualTargetForBoard(saveData.board),
  }));
  const [focusTileRequest, setFocusTileRequest] =
    useState<JourneyFocusRequest | null>(null);
  const [journeyEntryNonce, setJourneyEntryNonce] = useState(0);

  // Cloud Auth & Controlled Sync State (Etapa E1)
  const [cloudUser, setCloudUser] = useState<CloudAuthUser | null>(null);
  useEffect(() => {
    setReferralStatusSummary(null);
    setOwnReferralLink(null);
  }, [cloudUser?.uid]);
  const activeLibraryExtrasKey = cloudUser?.uid || saveData.profile.id;
  const [libraryExtras, setLibraryExtras] = useState<LibraryPremiumExtrasState>(() =>
    loadLibraryExtras(saveData.profile.id)
  );
  const libraryExtrasRef = useRef<LibraryPremiumExtrasState>(libraryExtras);
  libraryExtrasRef.current = libraryExtras;

  useEffect(() => {
    const loaded = loadLibraryExtras(activeLibraryExtrasKey);
    libraryExtrasRef.current = loaded;
    setLibraryExtras(loaded);
  }, [activeLibraryExtrasKey]);

  const commitLibraryExtras = useCallback((next: LibraryPremiumExtrasState) => {
    const authUid = auth.currentUser?.uid;
    const normalizedNext =
      authUid && auth.currentUser?.emailVerified
        ? { ...next, accountId: authUid }
        : next;
    saveLibraryExtras(normalizedNext);
    libraryExtrasRef.current = normalizedNext;
    setLibraryExtras(normalizedNext);
    if (authUid && auth.currentUser?.emailVerified) {
      void pushLibraryExtrasToCloud(authUid, normalizedNext).catch(() => {});
    }
    return normalizedNext;
  }, []);

  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('signed_out');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudDiagnostic, setCloudDiagnostic] =
    useState<CloudSyncDiagnosticReport | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [showRedirectFallback, setShowRedirectFallback] = useState(false);
  const [cloudConflict, setCloudConflict] = useState<CloudLocalConflict | null>(
    null
  );
  const [cloudRevision, setCloudRevision] = useState(0);
  const [cloudMigratedFromLocal, setCloudMigratedFromLocal] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [cloudImportModal, setCloudImportModal] = useState<{
    remoteSave: GameSaveData;
    remoteRevision: number;
    remoteMigratedFromLocal: boolean;
    initialJsonPayload?: { fileName: string; jsonText: string } | null;
  } | null>(null);
  const [cloudImportBusy, setCloudImportBusy] = useState(false);
  const [cloudImportError, setCloudImportError] = useState<string | null>(null);
  const [cloudImportDiagnostic, setCloudImportDiagnostic] =
    useState<CloudSyncDiagnosticReport | null>(null);

  const cloudUserRef = useRef<CloudAuthUser | null>(null);
  const cloudReadyRef = useRef(false);
  const cloudRevisionRef = useRef(0);
  const lastConfirmedCloudKeyRef = useRef<string | null>(null);
  const pendingWriteRef = useRef<{
    saveData: GameSaveData;
    isReset: boolean;
  } | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const syncInFlightRef = useRef(false);
  const activeFlushPromiseRef = useRef<Promise<boolean> | null>(null);
  const cloudUnsubRef = useRef<(() => void) | null>(null);
  const authSessionEpochRef = useRef(0);

  // Adventure Club & E3A Real-Time Shared Journey State (strictly scoped & released on sign-out/leave)
  const [clubMembership, setClubMembership] =
    useState<UserClubMembership | null>(null);
  const [clubMembershipLoading, setClubMembershipLoading] = useState(false);
  const [userActiveClubs, setUserActiveClubs] = useState<AdventureClub[]>([]);
  const [switchingClubBusy, setSwitchingClubBusy] = useState(false);
  const [activeClub, setActiveClub] = useState<AdventureClub | null>(null);
  const [activeClubLoading, setActiveClubLoading] = useState(false);
  const [clubMembers, setClubMembers] = useState<ClubMember[]>([]);
  const [clubProgressByUid, setClubProgressByUid] = useState<
    Record<string, ClubMemberProgress>
  >({});
  const [clubSyncStatus, setClubSyncStatus] =
    useState<ClubProgressSyncStatus>('idle');
  const [clubStreamError, setClubStreamError] = useState<string | null>(null);

  // Etapa S2: Club Rankings Real-Time State (automatic for active club members)
  const [clubRankingsByUid, setClubRankingsByUid] = useState<
    Record<string, ClubMemberRankingSummary>
  >({});
  const [clubRankingSyncStatus, setClubRankingSyncStatus] =
    useState<ClubRankingSyncStatus>('idle');

  // Etapa S1: Club Shared Books Real-Time State (opt-in per book, strictly isolated from users/{uid}.saveData)
  const [clubSharedBooks, setClubSharedBooks] = useState<ClubSharedBook[]>([]);
  const [clubSharedBooksSyncStatus, setClubSharedBooksSyncStatus] =
    useState<ClubSharedBooksSyncStatus>('idle');
  const [clubSharedBooksLoadedClubId, setClubSharedBooksLoadedClubId] =
    useState<string | null>(null);

  // In-App Club Nudges ("Dar toque") — lightweight, rate-limited encouragement signals
  const [clubIncomingNudges, setClubIncomingNudges] = useState<ClubNudge[]>([]);
  const [clubOutgoingNudges, setClubOutgoingNudges] = useState<ClubNudge[]>([]);
  const [dismissedNudgeKeys, setDismissedNudgeKeys] = useState<Set<string>>(
    () => new Set()
  );
  const [sendingNudgeUid, setSendingNudgeUid] = useState<string | null>(null);
  const [nudgeLocalVersion, setNudgeLocalVersion] = useState(0);

  const activeClubIdRef = useRef<string | null>(null);
  const ownShareBoardPositionRef = useRef(false);
  const ownShareClubRankingsRef = useRef(false);
  const clubSharedBooksRef = useRef<ClubSharedBook[]>([]);
  clubSharedBooksRef.current = clubSharedBooks;
  const sharedBooksSyncPromiseRef = useRef<Promise<void> | null>(null);
  const sharedBooksSyncTimerRef = useRef<number | null>(null);
  const sharedBooksDeniedKeyRef = useRef<string | null>(null);

  const lastPublishedClubProgressRef = useRef<{
    clubId: string;
    uid: string;
    fingerprint: string;
  } | null>(null);
  const queuedClubProgressRef = useRef<{
    clubId: string;
    uid: string;
    snapshot: SharedProgressSnapshot;
  } | null>(null);
  const clubPublishPromiseRef = useRef<Promise<void> | null>(null);

  const lastPublishedClubRankingRef = useRef<{
    clubId: string;
    uid: string;
    fingerprint: string;
  } | null>(null);
  const queuedClubRankingRef = useRef<{
    clubId: string;
    uid: string;
    snapshot: SharedRankingSnapshot;
  } | null>(null);
  const clubRankingPublishPromiseRef = useRef<Promise<void> | null>(null);

  // Sync audio setting
  useEffect(() => {
    soundFX.setEnabled(saveData.profile.soundEnabled);
  }, [saveData.profile.soundEnabled]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 4200);
  }, []);

  const handleClearPendingInvite = useCallback(() => {
    clearPendingClubInvite();
    setPendingInviteToken(null);
  }, []);

  // Auto-open the Club screen once when arriving with a preserved invite link
  // (e.g., after Google redirect login or recovering an onboarded cloud account)
  useEffect(() => {
    if (!pendingInviteToken || !saveData.onboarded) return;
    if (isReadingModeLocked(saveRef.current)) return;
    if (autoOpenedInviteRef.current === pendingInviteToken) return;
    autoOpenedInviteRef.current = pendingInviteToken;
    setCurrentScreen('club');
  }, [pendingInviteToken, saveData.onboarded]);

  /**
   * Updates local state & localStorage ONLY (does not enqueue a cloud write).
   * Used when adopting a confirmed remote cloud snapshot or switching accounts.
   */
  const applyLocalOnlySave = useCallback(
    (next: GameSaveData, options?: { clearModals?: boolean }) => {
      saveRef.current = next;
      saveGameData(next);
      setSaveData(next);
      // Synchronously align coinWallet to the active playerId in the same render batch
      // so mascot colors & accessories never flash a previous account's state.
      const nextWallet =
        coinWalletRef.current.playerId === next.profile.id
          ? coinWalletRef.current
          : loadCoinWallet(next.profile.id);
      if (nextWallet !== coinWalletRef.current) {
        coinWalletRef.current = nextWallet;
        setCoinWallet(nextWallet);
      }
      // Silently seed already-earned celebrations on remote snapshot / account switch
      // so cloud sync or reload never re-triggers full-screen celebrations.
      const nextTz = getPersistedPlayerTimeZone(next.profile.id);
      const nextStreak = computeReadingStreak({
        missionHistory: next.missionHistory,
        archivedSessions: archivedReadingSessionsRef.current,
        protectedDateKeys: getProtectedStreakDateKeys(nextWallet),
        timeZone: nextTz,
        nowMs: Date.now(),
      });
      seedSeenCelebrationsFromSave(next, nextStreak);
      if (options?.clearModals) {
        setMissionReceipt(null);
        setBookCelebration(null);
        setCelebrationQueue([]);
        setReplayCelebration(null);
      }
      setSettledBoard({
        steps: next.board.totalSteps,
        tile: getVisualTargetForBoard(next.board),
      });
    },
    []
  );

  const flushPendingCloudSync = useCallback(async (): Promise<boolean> => {
    if (activeFlushPromiseRef.current) {
      return activeFlushPromiseRef.current;
    }
    const activeUser = cloudUserRef.current;
    if (!activeUser || !cloudReadyRef.current) return false;
    if (!pendingWriteRef.current) return true;

    const epoch = authSessionEpochRef.current;
    syncInFlightRef.current = true;

    const runFlush = async (): Promise<boolean> => {
      let allSucceeded = true;
      try {
        while (
          pendingWriteRef.current &&
          cloudUserRef.current?.uid === activeUser.uid &&
          authSessionEpochRef.current === epoch &&
          cloudReadyRef.current
        ) {
          const job = pendingWriteRef.current;
          pendingWriteRef.current = null;

          const targetKey = getCloudSyncStateKey(job.saveData, activeUser.uid);
          if (!job.isReset && targetKey === lastConfirmedCloudKeyRef.current) {
            setPendingCloudSyncFlag(activeUser.uid, false);
            setCloudStatus('synced');
            setCloudError(null);
            setCloudDiagnostic(null);
            continue;
          }

          setCloudStatus('syncing');
          setCloudError(null);
          setCloudDiagnostic(null);

          try {
            const result = await syncSaveToCloud(activeUser, job.saveData, {
              isReset: job.isReset,
              expectedRevision: cloudRevisionRef.current,
            });

            if (authSessionEpochRef.current !== epoch) {
              allSucceeded = false;
              break;
            }

            if (result.status === 'remote_conflict') {
              pendingWriteRef.current = null;
              cloudReadyRef.current = false;
              setCloudConflict({
                kind: 'remote_reset_conflict',
                user: activeUser,
                localSave: job.saveData,
                cloudSave: result.remoteSave,
                localFingerprint: '',
                cloudMigratedFromLocal: true,
                cloudDocExists: true,
                cloudRevision: result.remoteRevision,
              });
              setCloudStatus('conflict');
              allSucceeded = false;
              break;
            }

            cloudRevisionRef.current = result.revision;
            setCloudRevision(result.revision);
            lastConfirmedCloudKeyRef.current = getCloudSyncStateKey(
              result.saveData,
              activeUser.uid
            );
            setPendingCloudSyncFlag(activeUser.uid, false);
            setLastSyncedAt(new Date().toISOString());
            setCloudStatus('synced');
            setCloudError(null);
            setCloudDiagnostic(null);

            if (result.status === 'merged_remote') {
              applyLocalOnlySave(result.saveData);
              showToast(
                'Progresso reconciliado automaticamente com outro dispositivo.'
              );
            }

            // Strictly AFTER individual cloud save confirmation in users/{uid},
            // queue shared club position publish if the player is in an active club with sharing enabled.
            const confirmedClubId = activeClubIdRef.current;
            if (confirmedClubId && ownShareBoardPositionRef.current) {
              const snapshot = buildSharedProgressSnapshotFromSave(result.saveData);
              const fp = getSharedProgressFingerprint(snapshot);
              const lastPub = lastPublishedClubProgressRef.current;
              if (
                !lastPub ||
                lastPub.clubId !== confirmedClubId ||
                lastPub.uid !== activeUser.uid ||
                lastPub.fingerprint !== fp
              ) {
                queuedClubProgressRef.current = {
                  clubId: confirmedClubId,
                  uid: activeUser.uid,
                  snapshot,
                };
              }
            }
          } catch (err) {
            allSucceeded = false;
            if (authSessionEpochRef.current === epoch) {
              // Preserve the newest job so manual retry or reconnecting online resumes safely
              pendingWriteRef.current = pendingWriteRef.current || job;
              setPendingCloudSyncFlag(activeUser.uid, true);
              setCloudStatus('error');
              setCloudError(formatCloudErrorForUser(err));
              setCloudDiagnostic(extractCloudDiagnostic(err));
            }
            break;
          }
        }
        return allSucceeded;
      } finally {
        syncInFlightRef.current = false;
        activeFlushPromiseRef.current = null;
      }
    };

    const promise = runFlush();
    activeFlushPromiseRef.current = promise;
    return promise;
  }, [applyLocalOnlySave, showToast]);

  const scheduleCloudSync = useCallback(
    (
      nextSave: GameSaveData,
      options?: { immediate?: boolean; isReset?: boolean; force?: boolean }
    ) => {
      const activeUser = cloudUserRef.current;
      if (!activeUser || !cloudReadyRef.current) {
        return;
      }

      const normalizedForUser: GameSaveData =
        nextSave.profile.id === activeUser.uid
          ? nextSave
          : {
              ...nextSave,
              profile: {
                ...nextSave.profile,
                id: activeUser.uid,
              },
            };

      const candidateKey = getCloudSyncStateKey(
        normalizedForUser,
        activeUser.uid
      );
      if (
        !options?.isReset &&
        !options?.force &&
        candidateKey === lastConfirmedCloudKeyRef.current &&
        !pendingWriteRef.current
      ) {
        return;
      }

      pendingWriteRef.current = {
        saveData: normalizedForUser,
        isReset: Boolean(options?.isReset),
      };
      setPendingCloudSyncFlag(activeUser.uid, true);

      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }

      if (options?.immediate) {
        void flushPendingCloudSync();
      } else {
        syncTimerRef.current = window.setTimeout(() => {
          syncTimerRef.current = null;
          void flushPendingCloudSync();
        }, 550);
      }
    },
    [flushPendingCloudSync]
  );

  const attachCloudListener = useCallback(
    (user: CloudAuthUser, epoch: number) => {
      if (cloudUnsubRef.current) {
        cloudUnsubRef.current();
        cloudUnsubRef.current = null;
      }

      cloudUnsubRef.current = subscribeToUserCloudSave(
        user.uid,
        ({ saveData: remoteSave, revision }) => {
          if (
            authSessionEpochRef.current !== epoch ||
            cloudUserRef.current?.uid !== user.uid ||
            !cloudReadyRef.current
          ) {
            return;
          }

          if (revision > 0 && revision <= cloudRevisionRef.current) {
            return;
          }

          const remoteKey = getCloudSyncStateKey(remoteSave, user.uid);
          if (remoteKey === lastConfirmedCloudKeyRef.current) {
            if (revision > cloudRevisionRef.current) {
              cloudRevisionRef.current = revision;
              setCloudRevision(revision);
            }
            return;
          }

          const currentLocal = saveRef.current;
          const currentLocalKey = getCloudSyncStateKey(currentLocal, user.uid);
          const hasLocalUnsyncedEdits =
            Boolean(pendingWriteRef.current) ||
            (lastConfirmedCloudKeyRef.current !== null &&
              currentLocalKey !== lastConfirmedCloudKeyRef.current);

          const isRemoteFreshReset =
            remoteSave.board.totalSteps === 0 &&
            remoteSave.books.length === 0 &&
            remoteSave.rewardLedger.length === 0 &&
            !remoteSave.onboarded;

          if (hasLocalUnsyncedEdits && !isRemoteFreshReset) {
            const reconciled = mergeLocalAndCloudSaves(
              remoteSave,
              currentLocal,
              user.uid
            );
            cloudRevisionRef.current = Math.max(
              cloudRevisionRef.current,
              revision
            );
            setCloudRevision(cloudRevisionRef.current);
            lastConfirmedCloudKeyRef.current = remoteKey;
            applyLocalOnlySave(reconciled);
            syncArchivedReadingSessions(reconciled, reconciled.profile.id);
            scheduleCloudSync(reconciled, { immediate: true });
            showToast('Alterações de outro dispositivo mescladas sem perdas.');
            return;
          }

          cloudRevisionRef.current = Math.max(
            cloudRevisionRef.current,
            revision
          );
          setCloudRevision(cloudRevisionRef.current);
          lastConfirmedCloudKeyRef.current = remoteKey;
          setPendingCloudSyncFlag(user.uid, false);
          applyLocalOnlySave(remoteSave, { clearModals: isRemoteFreshReset });
          setLastSyncedAt(new Date().toISOString());
          setCloudStatus('synced');
          setCloudError(null);
          setCloudDiagnostic(null);
        },
        (err) => {
          if (authSessionEpochRef.current !== epoch) return;
          setCloudStatus('error');
          setCloudError(formatCloudErrorForUser(err));
          setCloudDiagnostic(extractCloudDiagnostic(err));
        }
      );
    },
    [applyLocalOnlySave, scheduleCloudSync, showToast]
  );

  // Boot Firebase Auth listener + capture pending redirect login result
  useEffect(() => {
    let active = true;

    void completeGoogleRedirectIfPending().then(({ error }) => {
      if (!active || !error) return;
      setCloudError(error.message);
      setShowRedirectFallback(Boolean(error.canFallbackToRedirect));
    });

    const unsubAuth = subscribeToAuthChanges((nextUser) => {
      if (!active) return;

      authSessionEpochRef.current += 1;
      const epoch = authSessionEpochRef.current;

      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      pendingWriteRef.current = null;

      if (cloudUnsubRef.current) {
        cloudUnsubRef.current();
        cloudUnsubRef.current = null;
      }

      if (!nextUser) {
        cloudUserRef.current = null;
        cloudReadyRef.current = false;
        cloudRevisionRef.current = 0;
        lastConfirmedCloudKeyRef.current = null;
        setCloudUser(null);
        setCloudConflict(null);
        setCloudImportModal(null);
        setCloudImportError(null);
        setCloudImportDiagnostic(null);
        setCloudRevision(0);
        setCloudMigratedFromLocal(false);
        setLastSyncedAt(null);
        setCloudError(null);
        setCloudDiagnostic(null);
        setCloudStatus('signed_out');
        explicitGoogleSetupRef.current = false;
        setExplicitGoogleSetup(false);

        if (getActivePlayerId() !== DEFAULT_PLAYER_ID) {
          setActivePlayerId(DEFAULT_PLAYER_ID);
          applyLocalOnlySave(loadGameSave(DEFAULT_PLAYER_ID), {
            clearModals: true,
          });
        }
        return;
      }

      if (!nextUser.emailVerified) {
        cloudUserRef.current = null;
        cloudReadyRef.current = false;
        setCloudUser(null);
        setCloudStatus('error');
        setCloudDiagnostic(null);
        setCloudError(
          'Sua conta Google precisa ter um e-mail verificado para sincronizar na nuvem.'
        );
        void signOutFromGoogle().catch(() => {});
        return;
      }

      cloudUserRef.current = nextUser;
      cloudReadyRef.current = false;
      setCloudUser(nextUser);
      setCloudConflict(null);
      setCloudError(null);
      setCloudDiagnostic(null);
      setCloudStatus('connecting');

      // Hydrate this UID's cached local save, wallet, and verified plan immediately
      // before the Firestore bootstrap round-trip completes so UI never flashes stale/local_reader cosmetics.
      const cachedUidSaveOnAuth = loadExistingLocalSave(nextUser.uid);
      const cachedPlanOnAuth = loadCachedPlanEntitlement(nextUser.uid);
      setPlanEntitlement(cachedPlanOnAuth);
      planTierRef.current = cachedPlanOnAuth.tier;
      if (
        cachedUidSaveOnAuth &&
        saveRef.current.profile.id !== nextUser.uid
      ) {
        applyLocalOnlySave(cachedUidSaveOnAuth);
      } else if (coinWalletRef.current.playerId !== nextUser.uid) {
        const uidWallet = loadCoinWallet(nextUser.uid);
        coinWalletRef.current = uidWallet;
        setCoinWallet(uidWallet);
      }

      const guestLocalSave = loadExistingLocalSave(DEFAULT_PLAYER_ID);
      const wantsExplicitSetup = explicitGoogleSetupRef.current;

      void bootstrapUserCloudSession(nextUser, guestLocalSave, {
        autoOnboard: !wantsExplicitSetup,
      })
        .then((result) => {
          if (!active || authSessionEpochRef.current !== epoch) return;

          if (result.status === 'conflict') {
            cloudReadyRef.current = false;
            setCloudConflict(result.conflict);
            setCloudStatus('conflict');
            return;
          }

          // Reconcile any unsynced offline progress OR more recent local profile/mascot edit cached under this same UID
          const cachedUidSave = loadExistingLocalSave(nextUser.uid);

          const localExtrasForUid = loadLibraryExtras(nextUser.uid);
          void pullAndMergeLibraryExtrasFromCloud(nextUser.uid, localExtrasForUid)
            .then(async (mergedExtras) => {
              if (!active || authSessionEpochRef.current !== epoch) return;
              saveLibraryExtras(mergedExtras);
              libraryExtrasRef.current = mergedExtras;
              setLibraryExtras(mergedExtras);
              await flushPendingLibraryExtrasSync(nextUser.uid, mergedExtras).catch(() => {});
            })
            .catch(() => {});
          const hadPendingOffline = hasPendingCloudSyncFlag(nextUser.uid);
          const localProfileNewerThanCloud = Boolean(
            cachedUidSave &&
              (cachedUidSave.profile.updatedAt || '') >
                (result.saveData.profile.updatedAt || '')
          );

          if (
            cachedUidSave &&
            (hadPendingOffline || localProfileNewerThanCloud) &&
            hasUnmergedLocalProgress(result.saveData, cachedUidSave)
          ) {
            const reconciledRaw = mergeLocalAndCloudSaves(
              result.saveData,
              cachedUidSave,
              nextUser.uid
            );
            const { saveData: reconciledBase } = wantsExplicitSetup
              ? { saveData: reconciledRaw }
              : ensureAutoOnboardedGoogleSave(reconciledRaw, nextUser);

            const pendingDraft = reconciledBase.onboarded
              ? loadPreLoginReadingDraft()
              : null;
            const draftImport = pendingDraft
              ? applyPreLoginReadingDraftToSave(reconciledBase, pendingDraft, {
                  timeZone: getPersistedPlayerTimeZone(reconciledBase.profile.id),
                })
              : null;
            if (pendingDraft) {
              clearPreLoginReadingDraft();
            }
            const reconciled = draftImport?.applied
              ? draftImport.nextState
              : reconciledBase;

            cloudRevisionRef.current = result.revision;
            setCloudRevision(result.revision);
            setCloudMigratedFromLocal(result.migratedFromLocal);
            lastConfirmedCloudKeyRef.current = getCloudSyncStateKey(
              result.saveData,
              nextUser.uid
            );
            applyLocalOnlySave(reconciled, { clearModals: true });
            setShowEntryGate(false);
            if (reconciled.onboarded) {
              explicitGoogleSetupRef.current = false;
              setExplicitGoogleSetup(false);
            }
            cloudReadyRef.current = true;
            attachCloudListener(nextUser, epoch);
            scheduleCloudSync(reconciled, { immediate: true });
            showToast(
              draftImport?.applied
                ? `Progresso reconciliado e leitura inicial (${draftImport.effectiveMinutes} min) importada!`
                : 'Progresso offline reconciliado com sua conta Google!'
            );
            return;
          }

          const { saveData: finalSaveBase, didAutoOnboard } = wantsExplicitSetup
            ? { saveData: result.saveData, didAutoOnboard: false }
            : ensureAutoOnboardedGoogleSave(result.saveData, nextUser);

          const pendingDraft = finalSaveBase.onboarded
            ? loadPreLoginReadingDraft()
            : null;
          const draftImport = pendingDraft
            ? applyPreLoginReadingDraftToSave(finalSaveBase, pendingDraft, {
                timeZone: getPersistedPlayerTimeZone(finalSaveBase.profile.id),
              })
            : null;
          if (pendingDraft) {
            clearPreLoginReadingDraft();
          }
          const finalSave = draftImport?.applied
            ? draftImport.nextState
            : finalSaveBase;

          cloudRevisionRef.current = result.revision;
          setCloudRevision(result.revision);
          setCloudMigratedFromLocal(result.migratedFromLocal);
          lastConfirmedCloudKeyRef.current = getCloudSyncStateKey(
            result.saveData,
            nextUser.uid
          );
          setPendingCloudSyncFlag(nextUser.uid, false);
          applyLocalOnlySave(finalSave, { clearModals: true });
          setShowEntryGate(false);
          if (finalSave.onboarded) {
            explicitGoogleSetupRef.current = false;
            setExplicitGoogleSetup(false);
          }
          cloudReadyRef.current = true;
          setCloudStatus('synced');
          setLastSyncedAt(new Date().toISOString());
          attachCloudListener(nextUser, epoch);
          if (didAutoOnboard || draftImport?.applied) {
            scheduleCloudSync(finalSave, { immediate: true });
          }
          if (draftImport?.applied) {
            showToast(
              draftImport.qualifiedForStreak
                ? `Leitura inicial de ${draftImport.effectiveMinutes} min importada para sua jornada!`
                : 'Sua leitura inicial foi registrada na sua jornada!'
            );
          }
        })
        .catch((err) => {
          if (!active || authSessionEpochRef.current !== epoch) return;
          cloudReadyRef.current = false;
          setCloudStatus('error');
          setCloudError(formatCloudErrorForUser(err));
          setCloudDiagnostic(extractCloudDiagnostic(err));

          // Allow offline play with this account's cached local snapshot if present
          const cachedUidSave = loadExistingLocalSave(nextUser.uid);
          if (cachedUidSave) {
            applyLocalOnlySave(cachedUidSave);
          }
        });
    });

    return () => {
      active = false;
      unsubAuth();
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      if (cloudUnsubRef.current) {
        cloudUnsubRef.current();
        cloudUnsubRef.current = null;
      }
    };
  }, [applyLocalOnlySave, attachCloudListener, scheduleCloudSync, showToast]);

  // E3A: Derived active club identity, privacy flag, explorer markers, and serialized publisher
  const activeClubId =
    clubMembership?.status === 'active' ? clubMembership.activeClubId : null;
  const resolvedClubMembers = useMemo(() => {
    const uid = cloudUser?.uid;
    if (!uid) return clubMembers;
    const livePawn = sanitizePawnIdForPlan(
      saveData.profile.pawnId,
      planEntitlement.tier
    );
    const liveName = saveData.profile.name.trim();
    return clubMembers.map((member) =>
      member.uid === uid
        ? {
            ...member,
            pawnId: livePawn,
            nickname: liveName || member.nickname,
          }
        : member
    );
  }, [
    clubMembers,
    cloudUser?.uid,
    saveData.profile.pawnId,
    saveData.profile.name,
    planEntitlement.tier,
  ]);
  const ownClubMember = useMemo(
    () => resolvedClubMembers.find((m) => m.uid === cloudUser?.uid) ?? null,
    [resolvedClubMembers, cloudUser?.uid]
  );
  const isOwnActiveClubMember = Boolean(
    activeClub &&
      activeClub.status === 'active' &&
      ownClubMember?.status === 'active'
  );
  const ownShareBoardPosition = isOwnActiveClubMember;
  const ownShareClubRankings = isOwnActiveClubMember;

  activeClubIdRef.current =
    activeClub && activeClub.status === 'active' ? activeClub.id : activeClubId;
  ownShareBoardPositionRef.current = ownShareBoardPosition;
  ownShareClubRankingsRef.current = ownShareClubRankings;

  const ownSharedSnapshot = useMemo(
    () => buildSharedProgressSnapshotFromSave(saveData),
    [saveData]
  );

  const clubExplorerMarkers = useMemo(
    () =>
      buildClubExplorerMarkers({
        currentUserUid: cloudUser?.uid,
        members: clubMembers,
        progressByUid: clubProgressByUid,
      }),
    [cloudUser?.uid, clubMembers, clubProgressByUid]
  );

  const incomingFriendRequestsCount = useMemo(() => {
    if (!cloudUser?.uid) return 0;
    return friendRequests.filter(
      (req) => req.status === 'pending' && req.recipientUid === cloudUser.uid
    ).length;
  }, [friendRequests, cloudUser?.uid]);

  const unreadSocialReactions = useMemo(
    () =>
      filterUnreadSocialReactions(
        ownSocialReactions,
        socialReactionsLastSeenMs,
        dismissedSocialReactionIds
      ),
    [ownSocialReactions, socialReactionsLastSeenMs, dismissedSocialReactionIds]
  );

  const unreadSocialReactionsCount = unreadSocialReactions.length;

  const friendsNavAlertCount =
    incomingFriendRequestsCount + unreadSocialReactionsCount;

  const handleMarkSocialReactionsSeen = useCallback(() => {
    const uid = cloudUser?.uid;
    const seenMs = Math.max(socialReactionsLastSeenMs, computeMarkAllReactionsSeenMs(ownSocialReactions));
    setSocialReactionsLastSeenMs(seenMs);
    setDismissedSocialReactionIds([]);
    if (uid && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(
          `lendora_social_reactions_seen_ms_v1:${uid}`,
          String(seenMs)
        );
        window.localStorage.removeItem(
          `lendora_social_reactions_dismissed_v1:${uid}`
        );
      } catch {
        // Ignore storage errors
      }
    }
    if (uid && cloudUser?.emailVerified) {
      void saveOwnSocialReactionsState(uid, { seenMs, dismissedIds: [] });
    }
  }, [cloudUser?.uid, cloudUser?.emailVerified, ownSocialReactions, socialReactionsLastSeenMs]);

  const handleDismissSocialReaction = useCallback(
    (reactionId: string) => {
      if (!reactionId) return;
      const uid = cloudUser?.uid;
      const base = dismissedSocialReactionIds.includes(reactionId)
        ? dismissedSocialReactionIds
        : [...dismissedSocialReactionIds, reactionId].slice(-120);
      setDismissedSocialReactionIds(base);
      if (uid && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            `lendora_social_reactions_dismissed_v1:${uid}`,
            JSON.stringify(base)
          );
        } catch {
          // Ignore storage errors
        }
      }
      if (uid && cloudUser?.emailVerified) {
        void saveOwnSocialReactionsState(uid, {
          seenMs: socialReactionsLastSeenMs,
          dismissedIds: base,
        });
      }
    },
    [cloudUser?.uid, cloudUser?.emailVerified, dismissedSocialReactionIds, socialReactionsLastSeenMs]
  );

  const playerColorHex = useMemo(() => {
    const safePawn = sanitizePawnIdForPlan(
      saveData.profile.pawnId,
      planEntitlement.tier
    );
    const equippedVariants = getEquippedPawnColorVariants(
      coinWallet,
      safePawn,
      planEntitlement.tier
    );
    if (equippedVariants.length > 0) {
      const def = getCosmeticDefinition(equippedVariants[0]);
      if (def?.swatchHex) return def.swatchHex;
    }
    return PAWN_DEFAULT_COLOR_METADATA[safePawn]?.swatchHex ?? null;
  }, [saveData.profile.pawnId, planEntitlement.tier, coinWallet]);

  const receivedBookReactionsByBookId = useMemo(() => {
    const activeMemberUids = clubMembers
      .filter((m) => m.status === 'active')
      .map((m) => m.uid);
    return groupReceivedBookReactionsByBookId({
      socialReactions: ownSocialReactions,
      clubSharedBooks,
      activeClubMemberUids: activeMemberUids,
      ownerUid: cloudUser?.uid ?? null,
    });
  }, [ownSocialReactions, clubSharedBooks, clubMembers, cloudUser?.uid]);

  const journeyExplorerMarkers = useMemo(() => {
    const seenUids = new Set<string>();
    const merged = [...clubExplorerMarkers];
    for (const m of merged) {
      seenUids.add(m.id);
    }
    for (const progress of Object.values(friendsProgressByUid)) {
      if (seenUids.has(progress.uid) || progress.uid === cloudUser?.uid) {
        continue;
      }
      const marker = friendProgressToJourneyMarker(progress);
      if (marker) {
        seenUids.add(marker.id);
        merged.push(marker);
      }
    }
    return merged;
  }, [clubExplorerMarkers, friendsProgressByUid, cloudUser?.uid]);

  const friendsCloudReady =
    cloudStatus === 'synced' || cloudStatus === 'syncing';

  // Etapa S3: Hydrate own readerDirectory & subscribe to own friendRequests and friendships
  useEffect(() => {
    const uid = cloudUser?.uid;
    if (uid && typeof window !== "undefined") {
      try {
        const sSeen = window.localStorage.getItem(`lendora_social_reactions_seen_ms_v1:${uid}`);
        const pSeen = sSeen ? Number(sSeen) : 0;
        if (Number.isFinite(pSeen) && pSeen > 0) {
          setSocialReactionsLastSeenMs((prev) => Math.max(prev, pSeen));
        }
      } catch {}
      try {
        const sDis = window.localStorage.getItem(`lendora_social_reactions_dismissed_v1:${uid}`);
        const pDis = sDis ? JSON.parse(sDis) : [];
        if (Array.isArray(pDis)) {
          const ids = pDis.filter((x) => typeof x === "string" && x.length > 0).slice(-120);
          setDismissedSocialReactionIds(ids);
        }
      } catch {}
    } else if (!uid) {
      setSocialReactionsLastSeenMs(0);
      setDismissedSocialReactionIds([]);
    }
    if (!uid || !cloudUser?.emailVerified || !friendsCloudReady) {
      setFriendDirectoryEntry(null);
      setFriendDirectoryLoadedForUid(null);
      setFriendRequests([]);
      setFriendships([]);
      setFriendsProgressByUid({});
      setOwnSocialReactions([]);
      lastFriendProgressFingerprintRef.current = null;
      lastFriendBooksFingerprintRef.current = null;
      return;
    }

    if (typeof window !== 'undefined') {
      try {
        const storedSeen = window.localStorage.getItem(
          `lendora_social_reactions_seen_ms_v1:${uid}`
        );
        const parsed = storedSeen ? Number(storedSeen) : 0;
        if (Number.isFinite(parsed) && parsed > 0) { setSocialReactionsLastSeenMs((prev) => Math.max(prev, parsed)); }
      } catch {}
      try {
        const storedDismissed = window.localStorage.getItem(
          `lendora_social_reactions_dismissed_v1:${uid}`
        );
        const parsedDismissed = storedDismissed ? JSON.parse(storedDismissed) : [];
        setDismissedSocialReactionIds(
          Array.isArray(parsedDismissed)
            ? parsedDismissed
                .filter((id): id is string => typeof id === 'string' && id.length > 0)
                .slice(-120)
            : []
        );
      } catch {}
    }

    let cancelled = false;
    fetchOwnReaderDirectory(uid)
      .then((entry) => {
        if (cancelled) return;
        setFriendDirectoryEntry(entry);
        if (entry) {
          setFriendPrivacySettings({
            discoverable: entry.discoverable,
            shareBoardPosition: entry.shareBoardPosition,
          });
        } else {
          setFriendPrivacySettings(DEFAULT_FRIEND_PRIVACY_SETTINGS);
        }
        setFriendDirectoryLoadedForUid(uid);
      })
      .catch(() => {
        if (!cancelled) setFriendDirectoryLoadedForUid(uid);
      });

    fetchOwnSocialReactionsState(uid).then((remoteState) => {
      if (cancelled || !remoteState) return;
      if (remoteState.seenMs > 0) {
        setSocialReactionsLastSeenMs((prev) => Math.max(prev, remoteState.seenMs));
        try {
          window.localStorage.setItem(`lendora_social_reactions_seen_ms_v1:${uid}`, String(remoteState.seenMs));
        } catch {}
      }
      if (remoteState.dismissedIds.length > 0) {
        setDismissedSocialReactionIds((prev) => Array.from(new Set([...prev, ...remoteState.dismissedIds])).slice(-120));
        try {
          window.localStorage.setItem(`lendora_social_reactions_dismissed_v1:${uid}`, JSON.stringify(remoteState.dismissedIds));
        } catch {}
      }
    }).catch(() => {});
    const currentWalletSnapshot = saveCoinWallet(
      coinWalletRef.current.playerId === uid
        ? coinWalletRef.current
        : loadCoinWallet(uid),
      uid
    );
    void flushPendingCoinWalletSync(uid, currentWalletSnapshot)
      .then(() => pullAndMergeCoinWalletFromCloud(uid, currentWalletSnapshot))
      .then((mergedWallet) => {
        if (cancelled) return;
        const persisted = saveCoinWallet(mergedWallet, uid);
        coinWalletRef.current = persisted;
        setCoinWallet(persisted);
        const mergedKeys = new Set([...currentWalletSnapshot.frozenDateKeys, ...currentWalletSnapshot.rescuedDateKeys, ...persisted.frozenDateKeys, ...persisted.rescuedDateKeys]);
        const cosmeticsChanged =
          persisted.equippedAccessoryId !== currentWalletSnapshot.equippedAccessoryId ||
          persisted.equippedFrameId !== currentWalletSnapshot.equippedFrameId ||
          JSON.stringify(persisted.equippedPawnColors ?? {}) !==
            JSON.stringify(currentWalletSnapshot.equippedPawnColors ?? {});
        if (
          mergedKeys.size > 0 ||
          persisted.balance !== currentWalletSnapshot.balance ||
          persisted.ownedCosmeticIds.length !== currentWalletSnapshot.ownedCosmeticIds.length ||
          cosmeticsChanged
        ) {
          void pushCoinWalletToCloud(uid, persisted).catch(() => {});
        }
        void mergeCoinWallets;
      })
      .catch(() => {});
    const unsubReqs = subscribeOwnFriendRequests(uid, (reqs) => {
      if (!cancelled) setFriendRequests(reqs);
    });
    const unsubFriends = subscribeOwnFriendships(uid, (items) => {
      if (!cancelled) setFriendships(items);
    });
    const unsubReactions = subscribeOwnSocialReactions(uid, (items) => {
      if (!cancelled) setOwnSocialReactions(items);
    });

    return () => {
      cancelled = true;
      unsubReqs();
      unsubFriends();
      unsubReactions();
    };
  }, [cloudUser?.uid, cloudUser?.emailVerified, friendsCloudReady]);

  // Etapa S3: Sync own zero-PII readerDirectory + friendCodes only when changed
  useEffect(() => {
    const uid = cloudUser?.uid;
    if (
      !uid ||
      !cloudUser?.emailVerified ||
      !friendsCloudReady ||
      friendDirectoryLoadedForUid !== uid
    ) {
      return;
    }
    let cancelled = false;
    const safePawn = sanitizePawnIdForPlan(
      saveData.profile.pawnId,
      planEntitlement.tier
    );
    syncOwnReaderDirectory({
      uid,
      nickname: saveData.profile.name,
      pawnId: safePawn,
      discoverable: friendPrivacySettings.discoverable,
      shareBoardPosition: friendPrivacySettings.shareBoardPosition,
      existingEntry: friendDirectoryEntry,
    })
      .then((updated) => {
        if (!cancelled && updated) {
          setFriendDirectoryEntry(updated);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    cloudUser?.uid,
    cloudUser?.emailVerified,
    friendsCloudReady,
    friendDirectoryLoadedForUid,
    saveData.profile.name,
    saveData.profile.pawnId,
    planEntitlement.tier,
    friendPrivacySettings.discoverable,
    friendPrivacySettings.shareBoardPosition,
    friendDirectoryEntry,
  ]);

  // Etapa S3: Fetch accepted friends' opt-in shared board positions (Spark-safe single getDoc per friend)
  const acceptedFriendUidsKey = useMemo(() => {
    if (!cloudUser?.uid) return '';
    return friendships
      .map((f) => getCounterpartFromFriendship(f, cloudUser.uid).friendUid)
      .sort()
      .join(',');
  }, [friendships, cloudUser?.uid]);

  useEffect(() => {
    const uid = cloudUser?.uid;
    if (!uid || !cloudUser?.emailVerified || !friendsCloudReady) return;
    const friendUids = acceptedFriendUidsKey
      ? acceptedFriendUidsKey.split(',').filter(Boolean)
      : [];
    if (friendUids.length === 0) {
      setFriendsProgressByUid({});
      return;
    }
    let cancelled = false;
    fetchFriendsSharedProgress(friendUids)
      .then((progressMap) => {
        if (!cancelled) setFriendsProgressByUid(progressMap);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    cloudUser?.uid,
    cloudUser?.emailVerified,
    friendsCloudReady,
    acceptedFriendUidsKey,
    currentScreen,
  ]);

  // Etapa S3: Sync own opt-in friendProfile/progress only when changed
  useEffect(() => {
    const uid = cloudUser?.uid;
    if (
      !uid ||
      !cloudUser?.emailVerified ||
      !friendsCloudReady ||
      friendDirectoryLoadedForUid !== uid
    ) {
      return;
    }
    const safePawn = sanitizePawnIdForPlan(
      saveData.profile.pawnId,
      planEntitlement.tier
    );
    const shouldPublish =
      friendPrivacySettings.shareBoardPosition && friendships.length > 0;
    const fp = JSON.stringify({
      uid,
      share: friendPrivacySettings.shareBoardPosition,
      hasFriends: friendships.length > 0,
      name: saveData.profile.name,
      pawn: safePawn,
      tile: saveData.board.currentTile,
      laps: saveData.board.lapsCompleted,
      steps: saveData.board.totalSteps,
      route: saveData.board.routeVersion ?? 'expedition_160',
    });
    if (lastFriendProgressFingerprintRef.current === fp) return;
    if (!shouldPublish && friendPrivacySettings.shareBoardPosition) {
      // No friends yet and sharing is enabled: defer writing until first friendship exists (Spark-safe)
      return;
    }
    lastFriendProgressFingerprintRef.current = fp;
    syncOwnFriendSharedProgress({
      uid,
      nickname: saveData.profile.name,
      pawnId: safePawn,
      shareBoardPosition: friendPrivacySettings.shareBoardPosition,
      routeVersion: saveData.board.routeVersion ?? 'expedition_160',
      currentTile: saveData.board.currentTile,
      lapsCompleted: saveData.board.lapsCompleted,
      totalSteps: saveData.board.totalSteps,
    }).catch(() => {});
  }, [
    cloudUser?.uid,
    cloudUser?.emailVerified,
    friendsCloudReady,
    friendDirectoryLoadedForUid,
    friendships.length,
    friendPrivacySettings.shareBoardPosition,
    saveData.profile.name,
    saveData.profile.pawnId,
    planEntitlement.tier,
    saveData.board.currentTile,
    saveData.board.lapsCompleted,
    saveData.board.totalSteps,
    saveData.board.routeVersion,
  ]);

  // Etapa S3: Sync own opt-in friendSharedBooks (reuses per-book sharedWithClub === true, idempotent diff)
  useEffect(() => {
    const uid = cloudUser?.uid;
    if (
      !uid ||
      !cloudUser?.emailVerified ||
      !friendsCloudReady ||
      friendships.length === 0
    ) {
      return;
    }
    const safePawn = sanitizePawnIdForPlan(
      saveData.profile.pawnId,
      planEntitlement.tier
    );
    const sharedSummary = saveData.books
      .filter((b) => b.sharedWithClub === true)
      .map(
        (b) =>
          `${b.id}:${b.title}:${b.author}:${b.genre}:${b.status}:${b.currentPage}/${b.totalPages}:${b.rating ?? ''}:${b.coverUrl ?? ''}`
      )
      .sort()
      .join('|');
    const fp = `${uid}|${saveData.profile.name}|${safePawn}|${sharedSummary}`;
    if (lastFriendBooksFingerprintRef.current === fp) return;
    lastFriendBooksFingerprintRef.current = fp;

    syncOwnFriendSharedBooks({
      ownerUid: uid,
      ownerNickname: saveData.profile.name,
      ownerPawnId: safePawn,
      books: saveData.books,
    }).catch(() => {});
  }, [
    cloudUser?.uid,
    cloudUser?.emailVerified,
    friendsCloudReady,
    friendships.length,
    saveData.profile.name,
    saveData.profile.pawnId,
    planEntitlement.tier,
    saveData.books,
  ]);

  const handleUpdateFriendPrivacySettings = useCallback(
    async (next: FriendPrivacySettings) => {
      setFriendPrivacySettings(next);
      const uid = cloudUserRef.current?.uid;
      if (!uid || !cloudUserRef.current?.emailVerified) return;
      const safePawn = sanitizePawnIdForPlan(
        saveRef.current.profile.pawnId,
        planTierRef.current
      );
      const updated = await syncOwnReaderDirectory({
        uid,
        nickname: saveRef.current.profile.name,
        pawnId: safePawn,
        discoverable: next.discoverable,
        shareBoardPosition: next.shareBoardPosition,
        existingEntry: friendDirectoryEntry,
      });
      if (updated) setFriendDirectoryEntry(updated);
      if (!next.shareBoardPosition) {
        await syncOwnFriendSharedProgress({
          uid,
          nickname: saveRef.current.profile.name,
          pawnId: safePawn,
          shareBoardPosition: false,
          routeVersion: saveRef.current.board.routeVersion ?? 'expedition_160',
          currentTile: saveRef.current.board.currentTile,
          lapsCompleted: saveRef.current.board.lapsCompleted,
          totalSteps: saveRef.current.board.totalSteps,
        });
      }
      showToast('Preferências de privacidade de amigos atualizadas.');
    },
    [friendDirectoryEntry, showToast]
  );

  const sharingMemberUidsKey = useMemo(() => {
    return clubMembers
      .filter((m) => m.status === 'active')
      .map((m) => m.uid)
      .sort()
      .join(',');
  }, [clubMembers]);

  const rankingMemberUidsKey = useMemo(() => {
    return clubMembers
      .filter((m) => m.status === 'active')
      .map((m) => m.uid)
      .sort()
      .join(',');
  }, [clubMembers]);

  const drainClubProgressPublishQueue = useCallback(async (): Promise<void> => {
    if (clubPublishPromiseRef.current) {
      return clubPublishPromiseRef.current;
    }

    const epoch = authSessionEpochRef.current;
    const run = async () => {
      try {
        while (queuedClubProgressRef.current) {
          const job = queuedClubProgressRef.current;
          queuedClubProgressRef.current = null;

          if (
            authSessionEpochRef.current !== epoch ||
            cloudUserRef.current?.uid !== job.uid ||
            !cloudReadyRef.current ||
            activeClubIdRef.current !== job.clubId ||
            !ownShareBoardPositionRef.current
          ) {
            break;
          }

          const fp = getSharedProgressFingerprint(job.snapshot);
          const lastPub = lastPublishedClubProgressRef.current;
          if (
            lastPub &&
            lastPub.clubId === job.clubId &&
            lastPub.uid === job.uid &&
            lastPub.fingerprint === fp &&
            !loadPendingClubProgressSync(job.uid, job.clubId)
          ) {
            continue;
          }

          setClubSyncStatus('syncing');
          try {
            const res = await publishOwnClubProgress({
              clubId: job.clubId,
              uid: job.uid,
              snapshot: job.snapshot,
            });
            if (authSessionEpochRef.current !== epoch) break;

            if (
              res.status === 'created' ||
              res.status === 'updated' ||
              res.status === 'unchanged'
            ) {
              lastPublishedClubProgressRef.current = {
                clubId: job.clubId,
                uid: job.uid,
                fingerprint: fp,
              };
              clearPendingClubProgressSync(job.uid, job.clubId);
              setClubSyncStatus('live');
            } else {
              // sharing_disabled or not_member
              clearPendingClubProgressSync(job.uid, job.clubId);
              lastPublishedClubProgressRef.current = null;
            }
          } catch {
            // Preserve latest snapshot offline for automatic retry upon reconnect without breaking solo play
            if (
              authSessionEpochRef.current === epoch &&
              activeClubIdRef.current === job.clubId &&
              ownShareBoardPositionRef.current
            ) {
              savePendingClubProgressSync(job.uid, job.clubId, job.snapshot);
              setClubSyncStatus('reconnecting');
            }
            break;
          }
        }
      } finally {
        clubPublishPromiseRef.current = null;
      }
    };

    const promise = run();
    clubPublishPromiseRef.current = promise;
    return promise;
  }, []);

  const enqueueClubProgressPublish = useCallback(
    (confirmedSave: GameSaveData, options?: { force?: boolean }) => {
      const user = cloudUserRef.current;
      const clubId = activeClubIdRef.current;
      if (
        !user ||
        !cloudReadyRef.current ||
        !clubId ||
        !ownShareBoardPositionRef.current
      ) {
        return;
      }

      const snapshot = buildSharedProgressSnapshotFromSave(confirmedSave);
      const fp = getSharedProgressFingerprint(snapshot);
      const lastPub = lastPublishedClubProgressRef.current;
      if (
        !options?.force &&
        lastPub &&
        lastPub.clubId === clubId &&
        lastPub.uid === user.uid &&
        lastPub.fingerprint === fp &&
        !loadPendingClubProgressSync(user.uid, clubId)
      ) {
        return;
      }

      queuedClubProgressRef.current = { clubId, uid: user.uid, snapshot };
      void drainClubProgressPublishQueue();
    },
    [drainClubProgressPublishQueue]
  );

  // 1. Subscribe to authenticated user's clubMembership/current pointer
  useEffect(() => {
    if (!cloudUser) {
      setClubMembership(null);
      setClubMembershipLoading(false);
      setUserActiveClubs([]);
      setSwitchingClubBusy(false);
      setActiveClub(null);
      setActiveClubLoading(false);
      setClubMembers([]);
      setClubProgressByUid({});
      setClubSyncStatus('idle');
      setClubRankingsByUid({});
      setClubRankingSyncStatus('idle');
      setClubSharedBooks([]);
      setClubSharedBooksSyncStatus('idle');
      setClubSharedBooksLoadedClubId(null);
      setClubStreamError(null);
      lastPublishedClubProgressRef.current = null;
      queuedClubProgressRef.current = null;
      lastPublishedClubRankingRef.current = null;
      queuedClubRankingRef.current = null;
      sharedBooksDeniedKeyRef.current = null;
      if (sharedBooksSyncTimerRef.current !== null) {
        window.clearTimeout(sharedBooksSyncTimerRef.current);
        sharedBooksSyncTimerRef.current = null;
      }
      return;
    }

    setClubMembershipLoading(true);
    setClubStreamError(null);
    const unsub = subscribeToUserClubMembership(
      cloudUser.uid,
      (nextMembership) => {
        setClubMembership(nextMembership);
        setClubMembershipLoading(false);
      },
      (err) => {
        setClubMembershipLoading(false);
        setClubStreamError(formatClubErrorForUser(err));
      }
    );

    return () => {
      unsub();
    };
  }, [cloudUser]);

  // 1A. Resolve manual Free/Premium entitlement once on verified sign-in (1 lightweight server-fresh read, Spark-safe, zero bulk writes)
  useEffect(() => {
    let cancelled = false;
    if (!cloudUser) {
      setPlanEntitlement(createDefaultFreeEntitlement());
      setPlanEntitlementResolvedForUid('local');
      return;
    }

    if (isMultiClubCreator(cloudUser.uid)) {
      const creatorPlan = resolveUserPlanEntitlement(cloudUser.uid, null);
      saveCachedPlanEntitlement(cloudUser.uid, creatorPlan);
      setPlanEntitlement(creatorPlan);
      setPlanEntitlementResolvedForUid(cloudUser.uid);
      return;
    }

    // Hydrate last verified entitlement from localStorage during server verification so Premium
    // mascot colors & Mundo Bruxo accessories never flash back to Free on startup.
    const cachedPlan = loadCachedPlanEntitlement(cloudUser.uid);
    setPlanEntitlement(cachedPlan);
    setPlanEntitlementResolvedForUid(null);
    void fetchUserPlanEntitlement(cloudUser.uid).then((resolved) => {
      if (!cancelled) {
        saveCachedPlanEntitlement(cloudUser.uid, resolved);
        setPlanEntitlement(resolved);
        setPlanEntitlementResolvedForUid(cloudUser.uid);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [cloudUser]);

  const canUseMultiClub = canUserUseMultiClub(
    cloudUser?.uid,
    planEntitlement.tier
  );

  // 1B. Multi-club users (Premium or authorized creator): subscribe to active clubs via single array-contains query (0 extra listeners for Free users)
  useEffect(() => {
    if (!cloudUser || !canUseMultiClub) {
      setUserActiveClubs([]);
      return;
    }

    const unsubClubs = subscribeToUserActiveClubs(
      cloudUser.uid,
      (clubs) => {
        setUserActiveClubs(clubs);
      },
      () => {
        // Non-blocking fallback: activeClubId listener still drives current club
      }
    );

    return () => {
      unsubClubs();
    };
  }, [cloudUser, canUseMultiClub]);

  // 1C. Self-heal multi-club user's pointer if another founder removed them or closed a club
  useEffect(() => {
    if (
      !cloudUser ||
      !canUseMultiClub ||
      !clubMembership ||
      clubMembership.status !== 'active'
    ) {
      return;
    }
    const validIds = new Set(userActiveClubs.map((c) => c.id));
    const currentIds = clubMembership.activeClubIds ?? [];
    const activeMissing =
      Boolean(clubMembership.activeClubId) &&
      userActiveClubs.length > 0 &&
      !validIds.has(clubMembership.activeClubId!);
    const staleInList =
      userActiveClubs.length > 0 && currentIds.some((id) => !validIds.has(id));
    if (activeMissing || staleInList) {
      void reconcileMultiClubMembership({
        uid: cloudUser.uid,
        validActiveClubs: userActiveClubs,
        planTier: planEntitlement.tier,
      });
    }
  }, [cloudUser, canUseMultiClub, clubMembership, userActiveClubs, planEntitlement.tier]);

  const handleSwitchActiveClub = useCallback(
    async (targetClubId: string) => {
      const user = cloudUserRef.current;
      const tier = planTierRef.current;
      if (!user || !canUserUseMultiClub(user.uid, tier)) return;
      if (targetClubId === activeClubIdRef.current) return;

      setSwitchingClubBusy(true);
      setClubStreamError(null);
      try {
        await switchSelectedActiveClub({
          uid: user.uid,
          targetClubId,
          planTier: tier,
        });
        const target = userActiveClubs.find((c) => c.id === targetClubId);
        showToast(
          target
            ? `Clube ativo alterado para "${target.name}".`
            : 'Clube ativo alterado.'
        );
      } catch (err) {
        const msg = formatClubErrorForUser(err);
        setClubStreamError(msg);
        showToast(msg);
      } finally {
        setSwitchingClubBusy(false);
      }
    },
    [showToast, userActiveClubs]
  );

  // 2. Subscribe to active club metadata & members roster ONLY when in an active club
  useEffect(() => {
    if (!cloudUser || !activeClubId) {
      setActiveClub(null);
      setActiveClubLoading(false);
      setClubMembers([]);
      setClubProgressByUid({});
      setClubSyncStatus('idle');
      setClubRankingsByUid({});
      setClubRankingSyncStatus('idle');
      setClubSharedBooks([]);
      setClubSharedBooksSyncStatus('idle');
      setClubSharedBooksLoadedClubId(null);
      lastPublishedClubProgressRef.current = null;
      queuedClubProgressRef.current = null;
      lastPublishedClubRankingRef.current = null;
      queuedClubRankingRef.current = null;
      sharedBooksDeniedKeyRef.current = null;
      if (sharedBooksSyncTimerRef.current !== null) {
        window.clearTimeout(sharedBooksSyncTimerRef.current);
        sharedBooksSyncTimerRef.current = null;
      }
      return;
    }

    setActiveClubLoading(true);
    setClubStreamError(null);
    const unsubClub = subscribeToClub(
      activeClubId,
      (nextClub) => {
        setActiveClub(nextClub);
        setActiveClubLoading(false);
      },
      (err) => {
        setActiveClubLoading(false);
        setClubStreamError(formatClubErrorForUser(err));
      }
    );

    const unsubMembers = subscribeToClubMembers(
      activeClubId,
      (nextMembers) => {
        setClubMembers(nextMembers);
      },
      (err) => {
        setClubStreamError(formatClubErrorForUser(err));
      }
    );

    return () => {
      unsubClub();
      unsubMembers();
    };
  }, [cloudUser, activeClubId]);

  // 3. Subscribe ONLY to individual progress docs for active members with shareBoardPosition === true
  useEffect(() => {
    if (!cloudUser || !activeClubId || !activeClub || activeClub.status !== 'active') {
      setClubProgressByUid({});
      setClubSyncStatus('idle');
      return;
    }

    const memberUids = sharingMemberUidsKey
      ? sharingMemberUidsKey.split(',').filter(Boolean)
      : [];

    if (memberUids.length === 0) {
      setClubProgressByUid({});
      setClubSyncStatus('live');
      return;
    }

    setClubSyncStatus('connecting');
    const unsubProgress = subscribeToSharedClubProgress({
      clubId: activeClubId,
      memberUids,
      onData: (nextProgress, meta) => {
        setClubProgressByUid(nextProgress);
        const ownDoc = nextProgress[cloudUser.uid];
        if (ownDoc) {
          lastPublishedClubProgressRef.current = {
            clubId: activeClubId,
            uid: cloudUser.uid,
            fingerprint: getSharedProgressFingerprint(ownDoc),
          };
        }
        if (meta.hasPendingWrites) {
          setClubSyncStatus('syncing');
        } else if (meta.fromCache) {
          setClubSyncStatus('reconnecting');
        } else {
          setClubSyncStatus('live');
        }
      },
      onError: () => {
        setClubSyncStatus('reconnecting');
      },
    });

    return () => {
      unsubProgress();
    };
  }, [cloudUser, activeClubId, activeClub, sharingMemberUidsKey]);

  // 3B. Subscribe ONLY to individual ranking docs for active members with shareClubRankings === true
  useEffect(() => {
    if (!cloudUser || !activeClubId || !activeClub || activeClub.status !== 'active') {
      setClubRankingsByUid({});
      setClubRankingSyncStatus('idle');
      return;
    }

    const memberUids = rankingMemberUidsKey
      ? rankingMemberUidsKey.split(',').filter(Boolean)
      : [];

    if (memberUids.length === 0) {
      setClubRankingsByUid({});
      setClubRankingSyncStatus('live');
      return;
    }

    setClubRankingSyncStatus('connecting');
    const unsubRankings = subscribeToSharedClubRankings({
      clubId: activeClubId,
      memberUids,
      onData: (nextRankings, meta) => {
        setClubRankingsByUid(nextRankings);
        const ownDoc = nextRankings[cloudUser.uid];
        if (ownDoc) {
          lastPublishedClubRankingRef.current = {
            clubId: activeClubId,
            uid: cloudUser.uid,
            fingerprint: getSharedRankingFingerprint(ownDoc),
          };
        }
        if (meta.hasPendingWrites) {
          setClubRankingSyncStatus('syncing');
        } else if (meta.fromCache) {
          setClubRankingSyncStatus('reconnecting');
        } else {
          setClubRankingSyncStatus('live');
        }
      },
      onError: () => {
        setClubRankingSyncStatus('reconnecting');
      },
    });

    return () => {
      unsubRankings();
    };
  }, [cloudUser, activeClubId, activeClub, rankingMemberUidsKey]);

  // 3C. Etapa S1: Subscribe to clubs/{clubId}/sharedBooks ONLY when in an active club
  useEffect(() => {
    if (!cloudUser || !activeClubId || !activeClub || activeClub.status !== 'active') {
      setClubSharedBooks([]);
      setClubSharedBooksSyncStatus('idle');
      setClubSharedBooksLoadedClubId(null);
      return;
    }

    setClubSharedBooksSyncStatus('connecting');
    setClubSharedBooksLoadedClubId(null);
    sharedBooksDeniedKeyRef.current = null;

    const unsubSharedBooks = subscribeToClubSharedBooks({
      clubId: activeClubId,
      onData: (nextBooks, meta) => {
        setClubSharedBooks(nextBooks);
        setClubSharedBooksLoadedClubId(activeClubId);
        if (meta.hasPendingWrites) {
          setClubSharedBooksSyncStatus('syncing');
        } else if (meta.fromCache) {
          setClubSharedBooksSyncStatus('reconnecting');
        } else {
          setClubSharedBooksSyncStatus('live');
        }
      },
      onError: () => {
        setClubSharedBooksSyncStatus('reconnecting');
      },
    });

    return () => {
      unsubSharedBooks();
    };
  }, [cloudUser, activeClubId, activeClub]);

  // 3D. In-App Club Nudges ("Dar toque"): subscribe to bounded incoming & outgoing signals for the active club
  useEffect(() => {
    if (
      !cloudUser ||
      !activeClubId ||
      !activeClub ||
      activeClub.status !== 'active'
    ) {
      setClubIncomingNudges([]);
      setClubOutgoingNudges([]);
      setDismissedNudgeKeys(new Set());
      setSendingNudgeUid(null);
      return;
    }

    setDismissedNudgeKeys(
      loadLocalDismissedNudgeKeys(activeClubId, cloudUser.uid)
    );

    const unsubNudges = subscribeToClubNudges({
      clubId: activeClubId,
      currentUserUid: cloudUser.uid,
      onIncoming: (incoming) => {
        setClubIncomingNudges(incoming);
      },
      onOutgoing: (outgoing) => {
        setClubOutgoingNudges(outgoing);
      },
    });

    return () => {
      unsubNudges();
    };
  }, [cloudUser, activeClubId, activeClub]);

  const ownSharedBooksCount = useMemo(
    () => saveData.books.filter((b) => Boolean(b.sharedWithClub)).length,
    [saveData.books]
  );

  const ownClubNicknameForBooks = useMemo(
    () => (ownClubMember?.nickname || saveData.profile.name).trim() || 'Leitor',
    [ownClubMember?.nickname, saveData.profile.name]
  );

  const ownClubPawnIdForBooks = ownClubMember?.pawnId || saveData.profile.pawnId;

  const desiredSharedBooksState = useMemo(() => {
    if (!cloudUser || !activeClub || activeClub.status !== 'active') {
      return {
        hasChanges: false,
        diffKey: '',
      };
    }
    const desired = buildDesiredSharedBookProjections({
      books: saveData.books,
      clubId: activeClub.id,
      ownerUid: cloudUser.uid,
      ownerNickname: ownClubNicknameForBooks,
      ownerPawnId: ownClubPawnIdForBooks,
    });
    const diff = computeSharedBooksSyncDiff({
      desiredProjections: desired,
      existingClubBooks: clubSharedBooks,
      ownerUid: cloudUser.uid,
    });
    if (!diff.hasChanges) {
      return { hasChanges: false, diffKey: '' };
    }
    const diffKey = [
      activeClub.id,
      cloudUser.uid,
      ...diff.toCreate.map((p) => `C:${p.id}:${getSharedBookFingerprint(p)}`),
      ...diff.toUpdate.map((p) => `U:${p.id}:${getSharedBookFingerprint(p)}`),
      ...diff.toDeleteIds.map((id) => `D:${id}`),
    ].join('|');
    return { hasChanges: true, diffKey };
  }, [
    cloudUser,
    activeClub,
    saveData.books,
    ownClubNicknameForBooks,
    ownClubPawnIdForBooks,
    clubSharedBooks,
  ]);

  // 4C. Etapa S1: Diff-based sync of ONLY the owner's explicitly shared books (`sharedWithClub === true`)
  useEffect(() => {
    if (
      !cloudUser ||
      !activeClub ||
      activeClub.status !== 'active' ||
      clubSharedBooksLoadedClubId !== activeClub.id ||
      !cloudReadyRef.current
    ) {
      return;
    }

    if (!desiredSharedBooksState.hasChanges) {
      return;
    }

    if (sharedBooksDeniedKeyRef.current === desiredSharedBooksState.diffKey) {
      return;
    }

    if (sharedBooksSyncTimerRef.current !== null) {
      window.clearTimeout(sharedBooksSyncTimerRef.current);
      sharedBooksSyncTimerRef.current = null;
    }

    const epoch = authSessionEpochRef.current;
    const clubId = activeClub.id;
    const ownerUid = cloudUser.uid;
    const diffKey = desiredSharedBooksState.diffKey;

    sharedBooksSyncTimerRef.current = window.setTimeout(() => {
      sharedBooksSyncTimerRef.current = null;
      if (sharedBooksSyncPromiseRef.current) return;

      const run = async () => {
        if (
          authSessionEpochRef.current !== epoch ||
          cloudUserRef.current?.uid !== ownerUid ||
          activeClubIdRef.current !== clubId ||
          !cloudReadyRef.current
        ) {
          return;
        }
        setClubSharedBooksSyncStatus('syncing');
        try {
          const res = await syncOwnSharedBooksToClub({
            clubId,
            ownerUid,
            ownerNickname: ownClubNicknameForBooks,
            ownerPawnId: ownClubPawnIdForBooks,
            books: saveRef.current.books,
            existingClubBooks: clubSharedBooksRef.current,
          });
          if (authSessionEpochRef.current !== epoch) return;

          if (res.status === 'synced' || res.status === 'unchanged') {
            sharedBooksDeniedKeyRef.current = null;
            setClubSharedBooksSyncStatus('live');
          } else if (res.status === 'permission_denied') {
            sharedBooksDeniedKeyRef.current = diffKey;
            setClubSharedBooksSyncStatus('error');
          } else {
            setClubSharedBooksSyncStatus('reconnecting');
          }
        } catch {
          if (authSessionEpochRef.current === epoch) {
            setClubSharedBooksSyncStatus('reconnecting');
          }
        } finally {
          sharedBooksSyncPromiseRef.current = null;
        }
      };

      sharedBooksSyncPromiseRef.current = run();
    }, 320);

    return () => {
      if (sharedBooksSyncTimerRef.current !== null) {
        window.clearTimeout(sharedBooksSyncTimerRef.current);
        sharedBooksSyncTimerRef.current = null;
      }
    };
  }, [
    cloudUser,
    activeClub,
    clubSharedBooksLoadedClubId,
    cloudStatus,
    desiredSharedBooksState,
    ownClubNicknameForBooks,
    ownClubPawnIdForBooks,
  ]);

  const drainClubRankingPublishQueue = useCallback(async (): Promise<void> => {
    if (clubRankingPublishPromiseRef.current) {
      return clubRankingPublishPromiseRef.current;
    }

    const epoch = authSessionEpochRef.current;
    const run = async () => {
      try {
        while (queuedClubRankingRef.current) {
          const job = queuedClubRankingRef.current;
          queuedClubRankingRef.current = null;

          if (
            authSessionEpochRef.current !== epoch ||
            cloudUserRef.current?.uid !== job.uid ||
            !cloudReadyRef.current ||
            activeClubIdRef.current !== job.clubId ||
            !ownShareClubRankingsRef.current
          ) {
            break;
          }

          const fp = getSharedRankingFingerprint(job.snapshot);
          const lastPub = lastPublishedClubRankingRef.current;
          if (
            lastPub &&
            lastPub.clubId === job.clubId &&
            lastPub.uid === job.uid &&
            lastPub.fingerprint === fp &&
            !loadPendingClubRankingSync(job.uid, job.clubId)
          ) {
            continue;
          }

          setClubRankingSyncStatus('syncing');
          try {
            const res = await publishOwnClubRanking({
              clubId: job.clubId,
              uid: job.uid,
              snapshot: job.snapshot,
            });
            if (authSessionEpochRef.current !== epoch) break;

            if (
              res.status === 'created' ||
              res.status === 'updated' ||
              res.status === 'unchanged'
            ) {
              lastPublishedClubRankingRef.current = {
                clubId: job.clubId,
                uid: job.uid,
                fingerprint: fp,
              };
              clearPendingClubRankingSync(job.uid, job.clubId);
              setClubRankingSyncStatus('live');
            } else if (
              res.status === 'rules_outdated' ||
              res.status === 'publish_denied'
            ) {
              savePendingClubRankingSync(job.uid, job.clubId, job.snapshot);
              setClubRankingSyncStatus('error');
              setClubStreamError(
                res.status === 'rules_outdated'
                  ? 'O Ranking do Clube exige a publicação das novas regras de segurança do Firestore no servidor. Sua participação no clube continua ativa.'
                  : 'Não foi possível publicar seu resumo estatístico no ranking do clube agora. Tentaremos novamente na próxima sincronização.'
              );
              break;
            } else if (res.status === 'unauthenticated') {
              setClubRankingSyncStatus('reconnecting');
              break;
            } else {
              clearPendingClubRankingSync(job.uid, job.clubId);
              lastPublishedClubRankingRef.current = null;
            }
          } catch {
            if (
              authSessionEpochRef.current === epoch &&
              activeClubIdRef.current === job.clubId &&
              ownShareClubRankingsRef.current
            ) {
              savePendingClubRankingSync(job.uid, job.clubId, job.snapshot);
              setClubRankingSyncStatus('reconnecting');
            }
            break;
          }
        }
      } finally {
        clubRankingPublishPromiseRef.current = null;
      }
    };

    const promise = run();
    clubRankingPublishPromiseRef.current = promise;
    return promise;
  }, []);

  const enqueueClubRankingPublish = useCallback(
    (snapshot: SharedRankingSnapshot, options?: { force?: boolean }) => {
      const user = cloudUserRef.current;
      const clubId = activeClubIdRef.current;
      if (
        !user ||
        !cloudReadyRef.current ||
        !clubId ||
        !ownShareClubRankingsRef.current
      ) {
        return;
      }

      const fp = getSharedRankingFingerprint(snapshot);
      const lastPub = lastPublishedClubRankingRef.current;
      if (
        !options?.force &&
        lastPub &&
        lastPub.clubId === clubId &&
        lastPub.uid === user.uid &&
        lastPub.fingerprint === fp &&
        !loadPendingClubRankingSync(user.uid, clubId)
      ) {
        return;
      }

      queuedClubRankingRef.current = { clubId, uid: user.uid, snapshot };
      void drainClubRankingPublishQueue();
    },
    [drainClubRankingPublishQueue]
  );

  // 4. Whenever individual cloud save is confirmed & sharing is active, sync club position (deduplicated)
  useEffect(() => {
    if (!cloudUser || !activeClub || activeClub.status !== 'active') return;
    if (!ownShareBoardPosition) {
      lastPublishedClubProgressRef.current = null;
      queuedClubProgressRef.current = null;
      clearPendingClubProgressSync(cloudUser.uid, activeClub.id);
      return;
    }
    if (cloudStatus !== 'synced' || !cloudReadyRef.current) return;

    enqueueClubProgressPublish(saveRef.current);
  }, [
    cloudUser,
    activeClub,
    ownShareBoardPosition,
    cloudStatus,
    cloudRevision,
    ownSharedSnapshot,
    enqueueClubProgressPublish,
  ]);

  // Flush pending cloud writes when hiding tab, regaining connectivity, or syncing local tabs
  useEffect(() => {
    const flushPrivateExtrasAndWallet = () => {
      const user = cloudUserRef.current;
      if (!user || !user.emailVerified || !user.uid || user.uid === 'guest_local') return;
      const extrasSnapshot =
        libraryExtrasRef.current && typeof libraryExtrasRef.current === 'object'
          ? libraryExtrasRef.current
          : loadLibraryExtras(user.uid);
      const walletSnapshot =
        coinWalletRef.current.playerId === user.uid
          ? coinWalletRef.current
          : loadCoinWallet(user.uid);
      void flushPendingLibraryExtrasSync(user.uid, extrasSnapshot).catch(() => {});
      void flushPendingCoinWalletSync(user.uid, walletSnapshot).catch(() => {});
    };

    const handleVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        flushPrivateExtrasAndWallet();
      }
      if (
        document.visibilityState === 'hidden' &&
        pendingWriteRef.current &&
        cloudReadyRef.current
      ) {
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        void flushPendingCloudSync();
      }
    };

    const handleOnline = () => {
      flushPrivateExtrasAndWallet();
      const user = cloudUserRef.current;
      if (user && cloudReadyRef.current && pendingWriteRef.current) {
        void flushPendingCloudSync().then((ok) => {
          if (ok && activeClubIdRef.current && ownShareBoardPositionRef.current) {
            enqueueClubProgressPublish(saveRef.current);
          }
        });
      } else if (
        user &&
        cloudReadyRef.current &&
        activeClubIdRef.current &&
        ownShareBoardPositionRef.current
      ) {
        const pendingClub = loadPendingClubProgressSync(
          user.uid,
          activeClubIdRef.current
        );
        if (pendingClub) {
          enqueueClubProgressPublish(saveRef.current, { force: true });
        }
      }
    };

    const handleStorageEvent = (event: StorageEvent) => {
      if (!event.key || !event.newValue) return;
      if (cloudUserRef.current) return; // Signed-in multi-tab sync is handled via Firestore snapshots
      if (isReadingModeLocked(saveRef.current)) return;

      const activeId = getActivePlayerId();
      if (event.key === `aventura_entre_paginas:save:${activeId}`) {
        applyLocalOnlySave(loadGameSave(activeId));
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrHide);
    window.addEventListener('online', handleOnline);
    window.addEventListener('storage', handleStorageEvent);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrHide);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, [applyLocalOnlySave, enqueueClubProgressPublish, flushPendingCloudSync]);

  const applySaveTransition = useCallback(
    <T,>(
      transform: (normalizedPrev: GameSaveData) => {
        nextState: GameSaveData;
        meta: T;
      },
      options?: { immediateCloudSync?: boolean }
    ): { prevState: GameSaveData; nextState: GameSaveData; meta: T } => {
      const current = saveRef.current;
      const normalizedPrev: GameSaveData = {
        ...current,
        dailyProgress: normalizeDailyProgress(current.dailyProgress),
      };
      const { nextState, meta } = transform(normalizedPrev);
      const activeUid = cloudUserRef.current?.uid;
      const scopedNext: GameSaveData =
        activeUid && nextState.profile.id !== activeUid
          ? {
              ...nextState,
              profile: {
                ...nextState.profile,
                id: activeUid,
              },
            }
          : nextState;

      saveRef.current = scopedNext;
      saveGameData(scopedNext);
      setSaveData(scopedNext);
      scheduleCloudSync(scopedNext, {
        immediate: Boolean(options?.immediateCloudSync),
      });

      // Detect newly earned habit / trophy celebrations strictly on real gameplay transitions
      const tz = getPersistedPlayerTimeZone(scopedNext.profile.id);
      const transitionNowMs = Date.now();
      const protectedKeysForStreak = getProtectedStreakDateKeys(
        coinWalletRef.current
      );
      const prevStreak = computeReadingStreak({
        missionHistory: normalizedPrev.missionHistory,
        archivedSessions: archivedReadingSessionsRef.current,
        protectedDateKeys: protectedKeysForStreak,
        timeZone: tz,
        nowMs: transitionNowMs,
      });
      const nextStreak = computeReadingStreak({
        missionHistory: scopedNext.missionHistory,
        archivedSessions: archivedReadingSessionsRef.current,
        protectedDateKeys: protectedKeysForStreak,
        timeZone: tz,
        nowMs: transitionNowMs,
      });
      const seenKeys = loadSeenCelebrationKeys(scopedNext.profile.id);
      const newCelebrations = detectNewCelebrationsForTransition({
        prevState: normalizedPrev,
        nextState: scopedNext,
        prevStreak,
        nextStreak,
        seenKeys,
        getAccentForTrophy: (trophy) => getTrophyVisualTheme(trophy).accentHex,
      });
      if (newCelebrations.length > 0) {
        markCelebrationKeysSeen(
          scopedNext.profile.id,
          newCelebrations.map((c) => c.eventKey)
        );
        setCelebrationQueue((prevQueue) => {
          const existingKeys = new Set(prevQueue.map((c) => c.eventKey));
          const uniqueAdditions = newCelebrations.filter(
            (c) => !existingKeys.has(c.eventKey)
          );
          return uniqueAdditions.length > 0
            ? [...prevQueue, ...uniqueAdditions]
            : prevQueue;
        });
      }

      return { prevState: normalizedPrev, nextState: scopedNext, meta };
    },
    [scheduleCloudSync]
  );

  const commitState = useCallback(
    (
      updater: (prev: GameSaveData) => GameSaveData,
      options?: { immediateCloudSync?: boolean }
    ) => {
      return applySaveTransition(
        (prev) => ({
          nextState: updater(prev),
          meta: undefined,
        }),
        options
      );
    },
    [applySaveTransition]
  );

  // Safeguard: if a user's resolved plan is Free (e.g. signed out or manually downgraded from Premium)
  // while their local/cloud save still holds a Premium-only pawn, gracefully revert to the default Free pawn
  // so Firestore security rules never reject future cloud syncs.
  useEffect(() => {
    const expectedResolutionKey = cloudUser ? cloudUser.uid : 'local';
    if (planEntitlementResolvedForUid !== expectedResolutionKey) {
      return;
    }
    if (
      planEntitlement.tier === 'free' &&
      !isPawnUnlockedForPlan(saveData.profile.pawnId, 'free')
    ) {
      commitState((prev) =>
        updatePlayerProfile(prev, {
          pawnId: sanitizePawnIdForPlan(prev.profile.pawnId, 'free'),
        })
      );
    }
  }, [
    cloudUser,
    planEntitlement.tier,
    planEntitlementResolvedForUid,
    saveData.profile.pawnId,
    commitState,
  ]);

  const replaceSaveState = useCallback(
    (
      next: GameSaveData,
      options?: { skipCloudSync?: boolean; isReset?: boolean }
    ) => {
      const activeUid = cloudUserRef.current?.uid;
      const scopedNext: GameSaveData =
        activeUid && next.profile.id !== activeUid
          ? {
              ...next,
              profile: {
                ...next.profile,
                id: activeUid,
              },
            }
          : next;

      saveRef.current = scopedNext;
      saveGameData(scopedNext);
      setSaveData(scopedNext);
      const nextWallet =
        coinWalletRef.current.playerId === scopedNext.profile.id
          ? coinWalletRef.current
          : loadCoinWallet(scopedNext.profile.id);
      if (nextWallet !== coinWalletRef.current) {
        coinWalletRef.current = nextWallet;
        setCoinWallet(nextWallet);
      }
      const nextTz = getPersistedPlayerTimeZone(scopedNext.profile.id);
      const nextStreak = computeReadingStreak({
        missionHistory: scopedNext.missionHistory,
        archivedSessions: archivedReadingSessionsRef.current,
        protectedDateKeys: getProtectedStreakDateKeys(nextWallet),
        timeZone: nextTz,
        nowMs: Date.now(),
      });
      seedSeenCelebrationsFromSave(scopedNext, nextStreak);
      setMissionReceipt(null);
      setBookCelebration(null);
      setCelebrationQueue([]);
      setReplayCelebration(null);
      setSettledBoard({
        steps: scopedNext.board.totalSteps,
        tile: getVisualTargetForBoard(scopedNext.board),
      });

      if (!options?.skipCloudSync) {
        scheduleCloudSync(scopedNext, {
          immediate: true,
          isReset: Boolean(options?.isReset),
        });
      }
    },
    [scheduleCloudSync]
  );

  // Google Auth & Cloud Sync UI Handlers
  const startGoogleSignIn = useCallback(
    async (options?: { allowSetup?: boolean }) => {
      if (isReadingModeLocked(saveRef.current)) {
        showToast('Pause o Modo Leitura antes de conectar sua conta Google.');
        return;
      }
      const allowSetup = Boolean(options?.allowSetup);
      explicitGoogleSetupRef.current = allowSetup;
      setExplicitGoogleSetup(allowSetup);
      setAuthBusy(true);
      setCloudError(null);
      setShowRedirectFallback(false);
      try {
        await signInWithGooglePopup();
      } catch (err) {
        explicitGoogleSetupRef.current = false;
        setExplicitGoogleSetup(false);
        const authErr = err as CloudAuthError;
        setCloudError(authErr?.message || formatCloudErrorForUser(err));
        if (authErr?.canFallbackToRedirect) {
          setShowRedirectFallback(true);
        }
      } finally {
        setAuthBusy(false);
      }
    },
    [showToast]
  );

  const handleSignInGoogle = useCallback(async () => {
    await startGoogleSignIn({ allowSetup: false });
  }, [startGoogleSignIn]);

  const handleSignInGoogleForSetup = useCallback(async () => {
    await startGoogleSignIn({ allowSetup: true });
  }, [startGoogleSignIn]);

  const handleSignInGoogleRedirect = useCallback(async () => {
    if (isReadingModeLocked(saveRef.current)) {
      showToast('Pause o Modo Leitura antes de conectar sua conta Google.');
      return;
    }
    setAuthBusy(true);
    setCloudError(null);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      const authErr = err as CloudAuthError;
      setCloudError(authErr?.message || formatCloudErrorForUser(err));
      setAuthBusy(false);
    }
  }, [showToast]);

  const handleSignOutGoogle = useCallback(async () => {
    if (isReadingModeLocked(saveRef.current)) {
      showToast('Pause a sessão de leitura antes de sair da conta Google.');
      return;
    }
    setAuthBusy(true);
    setCloudError(null);
    try {
      // Best-effort flush of pending cloud writes before disconnecting
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      if (pendingWriteRef.current && cloudReadyRef.current) {
        await flushPendingCloudSync();
      }
      await signOutFromGoogle();
      setShowEntryGate(true);
      setCurrentScreen('board');
      showToast('Sessão encerrada. Escolha como deseja entrar no Lendora.');
    } catch (err) {
      setCloudError(formatCloudErrorForUser(err));
    } finally {
      setAuthBusy(false);
    }
  }, [flushPendingCloudSync, showToast]);

  const handleOpenEntryScreen = useCallback(() => {
    if (isReadingModeLocked(saveRef.current)) {
      showToast('Pause a sessão de leitura antes de voltar à tela inicial.');
      return;
    }
    setShowEntryGate(true);
    setCurrentScreen('board');
  }, [showToast]);

  const handleResolveImportOrMerge = useCallback(async () => {
    if (!cloudConflict) return;
    const epoch = authSessionEpochRef.current;
    setAuthBusy(true);
    setCloudError(null);
    setCloudDiagnostic(null);
    try {
      const committed = await mergeLocalSaveIntoCloud(
        cloudConflict.user,
        cloudConflict.localSave
      );
      if (authSessionEpochRef.current !== epoch) return;

      const pendingDraft = loadPreLoginReadingDraft();
      const draftImport = pendingDraft
        ? applyPreLoginReadingDraftToSave(committed.saveData, pendingDraft, {
            timeZone: getPersistedPlayerTimeZone(committed.saveData.profile.id),
          })
        : null;
      if (pendingDraft) {
        clearPreLoginReadingDraft();
      }
      const nextResolvedSave = draftImport?.applied
        ? draftImport.nextState
        : committed.saveData;

      cloudRevisionRef.current = committed.revision;
      setCloudRevision(committed.revision);
      setCloudMigratedFromLocal(committed.migratedFromLocal);
      lastConfirmedCloudKeyRef.current = getCloudSyncStateKey(
        committed.saveData,
        cloudConflict.user.uid
      );
      setPendingCloudSyncFlag(cloudConflict.user.uid, false);
      applyLocalOnlySave(nextResolvedSave, { clearModals: true });
      setShowEntryGate(false);
      setCloudConflict(null);
      cloudReadyRef.current = true;
      setCloudStatus('synced');
      setCloudError(null);
      setCloudDiagnostic(null);
      setLastSyncedAt(new Date().toISOString());
      attachCloudListener(cloudConflict.user, epoch);
      if (draftImport?.applied) {
        scheduleCloudSync(nextResolvedSave, { immediate: true });
      }
      soundFX.playFanfare();
      showToast(
        cloudConflict.kind === 'import_offer'
          ? 'Progresso local importado com sucesso para sua conta Google!'
          : 'Progresso local e da nuvem mesclados sem duplicar recompensas!'
      );
    } catch (err) {
      setCloudError(formatCloudErrorForUser(err));
      setCloudDiagnostic(extractCloudDiagnostic(err));
      setCloudStatus('error');
    } finally {
      setAuthBusy(false);
    }
  }, [applyLocalOnlySave, attachCloudListener, cloudConflict, scheduleCloudSync, showToast]);

  const handleResolveUseCloudOnly = useCallback(async () => {
    if (!cloudConflict) return;
    const epoch = authSessionEpochRef.current;
    setAuthBusy(true);
    setCloudError(null);
    setCloudDiagnostic(null);
    try {
      if (cloudConflict.kind === 'remote_reset_conflict') {
        const remoteSave = cloudConflict.cloudSave;
        cloudRevisionRef.current = cloudConflict.cloudRevision;
        setCloudRevision(cloudConflict.cloudRevision);
        lastConfirmedCloudKeyRef.current = getCloudSyncStateKey(
          remoteSave,
          cloudConflict.user.uid
        );
        setPendingCloudSyncFlag(cloudConflict.user.uid, false);
        applyLocalOnlySave(remoteSave, { clearModals: true });
        setShowEntryGate(false);
        setCloudConflict(null);
        cloudReadyRef.current = true;
        setCloudStatus('synced');
        setCloudError(null);
        setCloudDiagnostic(null);
        setLastSyncedAt(new Date().toISOString());
        attachCloudListener(cloudConflict.user, epoch);
        showToast('Aventura mais recente recuperada da nuvem!');
        return;
      }

      const committed = await confirmUseCloudOnly(cloudConflict);
      if (authSessionEpochRef.current !== epoch) return;

      const pendingDraft = loadPreLoginReadingDraft();
      const draftImport = pendingDraft
        ? applyPreLoginReadingDraftToSave(committed.saveData, pendingDraft, {
            timeZone: getPersistedPlayerTimeZone(committed.saveData.profile.id),
          })
        : null;
      if (pendingDraft) {
        clearPreLoginReadingDraft();
      }
      const nextResolvedSave = draftImport?.applied
        ? draftImport.nextState
        : committed.saveData;

      cloudRevisionRef.current = committed.revision;
      setCloudRevision(committed.revision);
      lastConfirmedCloudKeyRef.current = getCloudSyncStateKey(
        committed.saveData,
        cloudConflict.user.uid
      );
      setPendingCloudSyncFlag(cloudConflict.user.uid, false);
      applyLocalOnlySave(nextResolvedSave, { clearModals: true });
      setShowEntryGate(false);
      setCloudConflict(null);
      cloudReadyRef.current = true;
      setCloudStatus('synced');
      setCloudError(null);
      setCloudDiagnostic(null);
      setLastSyncedAt(new Date().toISOString());
      attachCloudListener(cloudConflict.user, epoch);
      if (draftImport?.applied) {
        scheduleCloudSync(nextResolvedSave, { immediate: true });
      }
      showToast(
        cloudConflict.kind === 'import_offer'
          ? 'Nova aventura iniciada na conta Google (backup local preservado).'
          : 'Aventura da nuvem carregada (backup local preservado).'
      );
    } catch (err) {
      setCloudError(formatCloudErrorForUser(err));
      setCloudDiagnostic(extractCloudDiagnostic(err));
      setCloudStatus('error');
    } finally {
      setAuthBusy(false);
    }
  }, [applyLocalOnlySave, attachCloudListener, cloudConflict, scheduleCloudSync, showToast]);

  const handleConfirmForceReset = useCallback(async () => {
    if (!cloudConflict || cloudConflict.kind !== 'remote_reset_conflict') {
      return;
    }
    const epoch = authSessionEpochRef.current;
    setAuthBusy(true);
    setCloudError(null);
    setCloudDiagnostic(null);
    try {
      const result = await syncSaveToCloud(
        cloudConflict.user,
        cloudConflict.localSave,
        {
          isReset: true,
          expectedRevision: cloudConflict.cloudRevision,
        }
      );
      if (authSessionEpochRef.current !== epoch) return;

      if (result.status === 'remote_conflict') {
        setCloudConflict({
          ...cloudConflict,
          cloudSave: result.remoteSave,
          cloudRevision: result.remoteRevision,
        });
        setCloudError(
          'Outro dispositivo enviou uma nova atualização novamente. Revise antes de confirmar.'
        );
        return;
      }

      cloudRevisionRef.current = result.revision;
      setCloudRevision(result.revision);
      lastConfirmedCloudKeyRef.current = getCloudSyncStateKey(
        result.saveData,
        cloudConflict.user.uid
      );
      setPendingCloudSyncFlag(cloudConflict.user.uid, false);
      applyLocalOnlySave(result.saveData, { clearModals: true });
      setCloudConflict(null);
      cloudReadyRef.current = true;
      setCloudStatus('synced');
      setCloudError(null);
      setCloudDiagnostic(null);
      setLastSyncedAt(new Date().toISOString());
      attachCloudListener(cloudConflict.user, epoch);
      showToast('Aventura reiniciada e sincronizada na nuvem.');
    } catch (err) {
      setCloudError(formatCloudErrorForUser(err));
      setCloudDiagnostic(extractCloudDiagnostic(err));
    } finally {
      setAuthBusy(false);
    }
  }, [applyLocalOnlySave, attachCloudListener, cloudConflict, showToast]);

  const handleRetryCloudSync = useCallback(async () => {
    const activeUser = cloudUserRef.current;
    if (!activeUser) return;
    setAuthBusy(true);
    setCloudError(null);
    setCloudDiagnostic(null);
    try {
      if (!cloudReadyRef.current) {
        const epoch = authSessionEpochRef.current;
        const guestLocalSave = loadExistingLocalSave(DEFAULT_PLAYER_ID);
        const result = await bootstrapUserCloudSession(
          activeUser,
          guestLocalSave
        );
        if (authSessionEpochRef.current !== epoch) return;

        if (result.status === 'conflict') {
          setCloudConflict(result.conflict);
          setCloudStatus('conflict');
          return;
        }

        const currentLocal = saveRef.current;
        const shouldReconcile =
          hasPendingCloudSyncFlag(activeUser.uid) &&
          hasUnmergedLocalProgress(result.saveData, currentLocal);
        const targetSave = shouldReconcile
          ? mergeLocalAndCloudSaves(result.saveData, currentLocal, activeUser.uid)
          : result.saveData;

        cloudRevisionRef.current = result.revision;
        setCloudRevision(result.revision);
        lastConfirmedCloudKeyRef.current = getCloudSyncStateKey(
          result.saveData,
          activeUser.uid
        );
        applyLocalOnlySave(targetSave);
        cloudReadyRef.current = true;
        attachCloudListener(activeUser, epoch);

        if (shouldReconcile) {
          scheduleCloudSync(targetSave, { immediate: true, force: true });
          const syncedOk = await flushPendingCloudSync();
          if (syncedOk) {
            showToast('Conexão restabelecida e progresso reconciliado na nuvem!');
          }
        } else {
          setPendingCloudSyncFlag(activeUser.uid, false);
          setCloudStatus('synced');
          setCloudError(null);
          setCloudDiagnostic(null);
          setLastSyncedAt(new Date().toISOString());
          showToast('Conexão com a nuvem restabelecida!');
        }
        return;
      }

      scheduleCloudSync(saveRef.current, { immediate: true, force: true });
      const syncedOk = await flushPendingCloudSync();
      if (syncedOk) {
        showToast('Progresso sincronizado com a nuvem!');
      }
    } catch (err) {
      setCloudStatus('error');
      setCloudError(formatCloudErrorForUser(err));
      setCloudDiagnostic(extractCloudDiagnostic(err));
    } finally {
      setAuthBusy(false);
    }
  }, [
    applyLocalOnlySave,
    attachCloudListener,
    flushPendingCloudSync,
    scheduleCloudSync,
    showToast,
  ]);

  const handleReloadFromCloud = useCallback(async () => {
    const activeUser = cloudUserRef.current;
    if (!activeUser) return;
    if (isReadingModeLocked(saveRef.current)) {
      showToast('Pause a leitura antes de recarregar da nuvem.');
      return;
    }
    setAuthBusy(true);
    setCloudError(null);
    setCloudDiagnostic(null);
    try {
      const latest = await fetchLatestUserCloudSave(activeUser.uid);
      if (!latest) {
        showToast('Nenhum dado encontrado na nuvem ainda.');
        return;
      }
      cloudRevisionRef.current = latest.revision;
      setCloudRevision(latest.revision);
      setCloudMigratedFromLocal(latest.migratedFromLocal);
      lastConfirmedCloudKeyRef.current = getCloudSyncStateKey(
        latest.saveData,
        activeUser.uid
      );
      pendingWriteRef.current = null;
      setPendingCloudSyncFlag(activeUser.uid, false);
      applyLocalOnlySave(latest.saveData, { clearModals: true });
      cloudReadyRef.current = true;
      setCloudStatus('synced');
      setCloudError(null);
      setCloudDiagnostic(null);
      setLastSyncedAt(new Date().toISOString());
      attachCloudListener(activeUser, authSessionEpochRef.current);
      showToast('Aventura recarregada diretamente da nuvem!');
    } catch (err) {
      setCloudStatus('error');
      setCloudError(formatCloudErrorForUser(err));
      setCloudDiagnostic(extractCloudDiagnostic(err));
    } finally {
      setAuthBusy(false);
    }
  }, [applyLocalOnlySave, attachCloudListener, showToast]);

  const handleOpenCloudImport = useCallback(
    async (initialJson?: { fileName: string; jsonText: string }) => {
      const activeUser = cloudUserRef.current;
      if (!activeUser) return;
      if (isReadingModeLocked(saveRef.current)) {
        showToast('Pause o Modo Leitura antes de importar progresso.');
        return;
      }

      setCloudImportError(null);
      setCloudImportDiagnostic(null);
      setAuthBusy(true);
      try {
        let remoteSave = saveRef.current;
        let remoteRevision = cloudRevisionRef.current;
        let remoteMigrated = cloudMigratedFromLocal;
        try {
          const latest = await fetchLatestUserCloudSave(activeUser.uid);
          if (latest) {
            remoteSave = latest.saveData;
            remoteRevision = latest.revision;
            remoteMigrated = latest.migratedFromLocal;
            cloudRevisionRef.current = latest.revision;
            setCloudRevision(latest.revision);
            setCloudMigratedFromLocal(latest.migratedFromLocal);
          }
        } catch {
          // Allow modal to open with current local cache; transaction will still verify server state
        }
        setCloudImportModal({
          remoteSave,
          remoteRevision,
          remoteMigratedFromLocal: remoteMigrated,
          initialJsonPayload: initialJson ?? null,
        });
      } finally {
        setAuthBusy(false);
      }
    },
    [cloudMigratedFromLocal, showToast]
  );

  const handleConfirmCloudImport = useCallback(
    async ({
      candidate,
      allowConflictMerge,
    }: {
      candidate: LocalImportCandidate;
      allowConflictMerge: boolean;
    }) => {
      const activeUser = cloudUserRef.current;
      if (!activeUser || !cloudImportModal) return;
      const epoch = authSessionEpochRef.current;

      setCloudImportBusy(true);
      setCloudImportError(null);
      setCloudImportDiagnostic(null);
      setCloudStatus('syncing');

      try {
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        pendingWriteRef.current = null;

        const result = await importSaveIntoCloudAccount({
          user: activeUser,
          candidateSave: candidate.saveData,
          expectedRevision: cloudImportModal.remoteRevision,
          allowConflictMerge,
          markLocalFingerprint:
            candidate.sourceKind === 'local_slot' ? candidate.fingerprint : null,
        });

        if (authSessionEpochRef.current !== epoch) return;

        if (
          result.status === 'concurrent_conflict' ||
          result.status === 'conflict_requires_confirmation'
        ) {
          cloudRevisionRef.current = result.remoteRevision;
          setCloudRevision(result.remoteRevision);
          setCloudMigratedFromLocal(result.remoteMigratedFromLocal);
          setCloudImportModal((prev) =>
            prev
              ? {
                  ...prev,
                  remoteSave: result.remoteSave,
                  remoteRevision: result.remoteRevision,
                  remoteMigratedFromLocal: result.remoteMigratedFromLocal,
                }
              : prev
          );
          setCloudStatus('conflict');
          setCloudImportError(
            result.status === 'concurrent_conflict'
              ? 'Outro dispositivo atualizou a nuvem enquanto você revisava. Confira o resumo atualizado abaixo antes de confirmar novamente.'
              : 'A nuvem possui progresso real. Revise a comparação abaixo e confirme para mesclar sem duplicar recompensas.'
          );
          return;
        }

        cloudRevisionRef.current = result.revision;
        setCloudRevision(result.revision);
        setCloudMigratedFromLocal(result.migratedFromLocal);
        lastConfirmedCloudKeyRef.current = getCloudSyncStateKey(
          result.saveData,
          activeUser.uid
        );
        pendingWriteRef.current = null;
        setPendingCloudSyncFlag(activeUser.uid, false);
        applyLocalOnlySave(result.saveData, { clearModals: true });
        cloudReadyRef.current = true;
        setCloudStatus('synced');
        setCloudError(null);
        setCloudDiagnostic(null);
        setLastSyncedAt(new Date().toISOString());
        attachCloudListener(activeUser, epoch);
        setCloudImportModal(null);
        soundFX.playFanfare();
        showToast(
          result.mode === 'full_import_into_empty_cloud'
            ? 'Progresso importado e confirmado no servidor! Backups preservados.'
            : 'Progresso mesclado e confirmado no servidor sem duplicar recompensas!'
        );
      } catch (err) {
        if (authSessionEpochRef.current !== epoch) return;
        setCloudStatus('error');
        const msg = formatCloudErrorForUser(err);
        const diag = extractCloudDiagnostic(err);
        setCloudImportError(msg);
        setCloudImportDiagnostic(diag);
        setCloudError(msg);
        setCloudDiagnostic(diag);
      } finally {
        setCloudImportBusy(false);
      }
    },
    [applyLocalOnlySave, attachCloudListener, cloudImportModal, showToast]
  );

  const handleBoardSettled = useCallback(
    (totalSteps: number, currentTile: number) => {
      setSettledBoard((prev) =>
        prev.steps === totalSteps && prev.tile === currentTile
          ? prev
          : { steps: totalSteps, tile: currentTile }
      );
    },
    []
  );

  // Live timer ticker + visibility/focus sync + visible-tab monotonic wall-clock jump guard
  useEffect(() => {
    const runningMissionId =
      saveData.activeMission?.status === 'running'
        ? saveData.activeMission.id
        : null;
    if (!runningMissionId) {
      lastVisibleTickRef.current = null;
      return;
    }

    const syncNow = () => {
      const now = Date.now();
      const mono =
        typeof performance !== 'undefined' ? performance.now() : null;

      if (document.visibilityState === 'visible' && mono !== null) {
        const prevTick = lastVisibleTickRef.current;
        if (prevTick && prevTick.missionId === runningMissionId) {
          const wallJump = now - prevTick.wallMs;
          const monoJump = mono - prevTick.monoMs;
          // Only flag significant live clock jumps while the reading screen stays continuously visible
          // (background/screen-off intervals reset lastVisibleTickRef on visibilitychange)
          if (wallJump - monoJump > 60_000 || wallJump < -10_000) {
            const trustedDelta = Math.max(0, monoJump);
            commitState((prev) =>
              recordMissionClockAnomaly(prev, now, trustedDelta)
            );
          }
        }
        lastVisibleTickRef.current = {
          missionId: runningMissionId,
          wallMs: now,
          monoMs: mono,
        };
      } else {
        lastVisibleTickRef.current = null;
      }

      setNowMs(now);
    };

    syncNow();
    const intervalId = window.setInterval(syncNow, 500);

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        // Clear monotonic anchor while hidden so genuine screen-off reading is never penalized
        lastVisibleTickRef.current = null;
      } else {
        lastVisibleTickRef.current = null;
        syncNow();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', syncNow);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', syncNow);
    };
  }, [saveData.activeMission?.id, saveData.activeMission?.status, commitState]);

  // Keep wall-clock fresh across midnight or tab resume even when no timer is running
  useEffect(() => {
    const refreshClock = () => setNowMs(Date.now());
    const id = window.setInterval(refreshClock, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshClock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', refreshClock);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', refreshClock);
    };
  }, []);

  const playerTimeZone = useMemo(
    () => getPersistedPlayerTimeZone(saveData.profile.id),
    [saveData.profile.id]
  );

  // Idempotently keep local reading-session archive synced with missionHistory
  useEffect(() => {
    const synced = syncArchivedReadingSessions(
      saveData.profile.id,
      saveData.missionHistory,
      playerTimeZone
    );
    setArchivedReadingSessions(synced);
  }, [saveData.profile.id, saveData.missionHistory, playerTimeZone]);

  const protectedStreakDateKeys = useMemo(
    () => getProtectedStreakDateKeys(coinWallet),
    [coinWallet.frozenDateKeys, coinWallet.rescuedDateKeys]
  );

  const readingStreakSummary = useMemo(
    () =>
      computeReadingStreak({
        missionHistory: saveData.missionHistory,
        archivedSessions: archivedReadingSessions,
        protectedDateKeys: protectedStreakDateKeys,
        timeZone: playerTimeZone,
        nowMs,
      }),
    [
      saveData.missionHistory,
      archivedReadingSessions,
      protectedStreakDateKeys,
      playerTimeZone,
      nowMs,
    ]
  );

  // Idempotently reconcile earned Reading Coins & auto-applied Streak Freezes from current save state (0 Firestore ops)
  useEffect(() => {
    const currentWallet =
      coinWalletRef.current.playerId === saveData.profile.id
        ? coinWalletRef.current
        : loadCoinWallet(saveData.profile.id);

    const reconciled = reconcileCoinWalletWithSave({
      wallet: currentWallet,
      saveData,
      archivedSessions: archivedReadingSessions,
      timeZone: playerTimeZone,
      nowMs: Date.now(),
    });

    if (
      reconciled.coinsEarnedDelta > 0 ||
      reconciled.autoFreezeAppliedDateKey !== null ||
      reconciled.openedChallengeChestIdsDelta.length > 0 ||
      reconciled.nextWallet.playerId !== coinWalletRef.current.playerId
    ) {
      commitCoinWallet(reconciled.nextWallet);
    }

    if (reconciled.openedChallengeChestIdsDelta.length > 0) {
      const openedChest = getChallengeChestById(
        reconciled.openedChallengeChestIdsDelta[0]
      );
      soundFX.playFanfare();
      showToast(
        openedChest
          ? `${openedChest.name} aberto! +${openedChest.rewardCoins} moedas extras creditadas!`
          : 'Baú de Desafio aberto! Moedas extras creditadas!'
      );
    }

    if (reconciled.autoFreezeAppliedDateKey) {
      showToast(
        `Congelamento automático aplicado! Sua ofensiva foi protegida em ${reconciled.autoFreezeAppliedDateKey}.`
      );
    }
  }, [
    saveData.profile.id,
    saveData.board.currentTile,
    saveData.board.lapsCompleted,
    saveData.missionHistory,
    saveData.books,
    saveData.bingo,
    saveData.rewardLedger,
    archivedReadingSessions,
    playerTimeZone,
    commitCoinWallet,
    showToast,
  ]);

  const streakRescueEligibility = useMemo(
    () =>
      evaluateStreakRescueEligibility({
        wallet: coinWallet,
        missionHistory: saveData.missionHistory,
        archivedSessions: archivedReadingSessions,
        timeZone: playerTimeZone,
        nowMs,
      }),
    [
      coinWallet,
      saveData.missionHistory,
      archivedReadingSessions,
      playerTimeZone,
      nowMs,
    ]
  );

  // Seed already-earned celebrations silently on mount / profile switch so reload never re-triggers them
  useEffect(() => {
    seedSeenCelebrationsFromSave(saveRef.current, readingStreakSummary);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveData.profile.id]);

  // In-App Club Nudges ("Dar toque"): derived active incoming reminders & daily anti-spam state
  const activeIncomingNudges = useMemo(() => {
    if (!cloudUser || !activeClub || activeClub.status !== 'active') return [];
    const activeMemberUids = clubMembers
      .filter((m) => m.status === 'active')
      .map((m) => m.uid);
    return filterActiveIncomingNudges({
      nudges: clubIncomingNudges,
      currentUserUid: cloudUser.uid,
      activeMemberUids,
      todayKey: readingStreakSummary.todayKey,
      nowMs,
      localDismissedKeys: dismissedNudgeKeys,
    });
  }, [
    cloudUser,
    activeClub,
    clubMembers,
    clubIncomingNudges,
    readingStreakSummary.todayKey,
    nowMs,
    dismissedNudgeKeys,
  ]);

  const sentNudgedUidsToday = useMemo(() => {
    if (!activeClub || activeClub.status !== 'active') return {};
    const localTodayMap = loadTodayNudgedUids(
      activeClub.id,
      readingStreakSummary.todayKey
    );
    return buildSentTodayRecipientMap({
      outgoingNudges: clubOutgoingNudges,
      todayKey: readingStreakSummary.todayKey,
      nowMs,
      localTodayMap,
    });
  }, [
    activeClub,
    clubOutgoingNudges,
    readingStreakSummary.todayKey,
    nowMs,
    nudgeLocalVersion,
  ]);

  const activeClubContributionMapRef = useRef<
    ReturnType<typeof buildClubChallengeContributionMap>
  >({});

  const handleSendClubNudge = useCallback(
    async (targetUid: string, targetNickname: string) => {
      const user = cloudUserRef.current;
      const clubId = activeClubIdRef.current;
      if (!user || !clubId || sendingNudgeUid !== null) return;

      const targetContribution = activeClubContributionMapRef.current[targetUid];
      if (targetContribution && !targetContribution.canReceiveNudge) {
        showToast(`${targetNickname} já contribuiu no desafio ativo do clube!`);
        return;
      }

      const todayKey = readingStreakSummary.todayKey;
      const senderNickname =
        (ownClubMember?.nickname || saveRef.current.profile.name).trim() ||
        'Leitor';
      const senderPawnId =
        ownClubMember?.pawnId || saveRef.current.profile.pawnId;

      setSendingNudgeUid(targetUid);
      try {
        const res = await sendClubNudge({
          clubId,
          senderUid: user.uid,
          senderNickname,
          senderPawnId,
          recipientUid: targetUid,
          dateKey: todayKey,
          nowMs: Date.now(),
        });

        setNudgeLocalVersion((v) => v + 1);

        if (res.status === 'sent') {
          soundFX.playChime();
          showToast(`Toque enviado para ${targetNickname} no clube!`);
        } else if (res.status === 'already_sent_today') {
          showToast(`Você já deu um toque para ${targetNickname} hoje.`);
        } else if (res.status === 'unavailable') {
          showToast('Sem conexão no momento. Tente enviar o toque novamente.');
        } else if (res.status === 'permission_denied') {
          showToast(
            'Não foi possível enviar o toque agora. Verifique se ambos estão ativos no clube.'
          );
        }
      } catch {
        showToast('Não foi possível enviar o toque agora. Tente novamente.');
      } finally {
        setSendingNudgeUid(null);
      }
    },
    [
      sendingNudgeUid,
      readingStreakSummary.todayKey,
      ownClubMember?.nickname,
      ownClubMember?.pawnId,
      showToast,
    ]
  );

  const handleDismissClubNudges = useCallback(() => {
    const user = cloudUserRef.current;
    const clubId = activeClubIdRef.current;
    if (!user || !clubId || activeIncomingNudges.length === 0) return;

    void dismissClubNudges({
      clubId,
      recipientUid: user.uid,
      nudges: activeIncomingNudges,
    }).then((nextKeys) => {
      setDismissedNudgeKeys(nextKeys);
    });
  }, [activeIncomingNudges]);

  const handleReadFromClubNudge = useCallback(() => {
    handleDismissClubNudges();
    const dest = resolveReadButtonDestination(saveRef.current.activeMission);
    if (dest === 'reading_mode') return;
    setClubSectionRequest(null);
    if (dest === 'timer_paused' || dest === 'timer_ready') {
      setCurrentScreen('timer');
      return;
    }
    skipNextScrollResetRef.current = true;
    setFocusTileRequest(null);
    setJourneyEntryNonce((prev) => prev + 1);
    setCurrentScreen('board');
  }, [handleDismissClubNudges]);

  // Livro em Comum do Clube — discrete progress (never depends on nowMs / timer tick)
  const [commonBookBusy, setCommonBookBusy] = useState(false);

  const activeClubCommonBook = useMemo(() => {
    if (!activeClub || activeClub.status !== 'active') return null;
    return extractClubCommonBookFromSharedDocs({
      sharedBooks: clubSharedBooks,
      founderUid: activeClub.founderUid,
    });
  }, [activeClub, clubSharedBooks]);

  const activeClubCommonBookSuggestions = useMemo(() => {
    if (!activeClub || activeClub.status !== 'active') return [];
    const activeUids = clubMembers
      .filter((m) => m.status === 'active')
      .map((m) => m.uid);
    return extractClubCommonBookSuggestionsFromSharedDocs({
      sharedBooks: clubSharedBooks,
      activeMemberUids: activeUids,
    });
  }, [activeClub, clubMembers, clubSharedBooks]);

  const activeClubCommonBookProgress = useMemo(() => {
    if (!cloudUser || !activeClub || activeClub.status !== 'active') return null;
    return computeClubCommonBookProgress({
      commonBook: activeClubCommonBook,
      currentUserUid: cloudUser.uid,
      members: clubMembers,
      ownBooks: saveData.books,
      ownMissionHistory: saveData.missionHistory,
      clubSharedBooks,
    });
  }, [
    cloudUser,
    activeClub,
    activeClubCommonBook,
    clubMembers,
    saveData.books,
    saveData.missionHistory,
    clubSharedBooks,
  ]);

  // Weekly Collective Club Challenge (+2 extra trail steps for contributors when goal hits 100%).
  // Uses minute-bucketed timestamp to avoid recalculating on every 1-second timer tick (Spark economy).
  const clubChallengeMinuteMs = Math.floor(nowMs / 60_000) * 60_000;
  const activeClubWeeklyChallenge = useMemo(() => {
    if (!cloudUser || !activeClub || activeClub.status !== 'active') {
      return null;
    }
    return computeClubWeeklyChallenge({
      currentUserUid: cloudUser.uid,
      members: clubMembers,
      rankingsByUid: clubRankingsByUid,
      todayKey: readingStreakSummary.todayKey,
      nowMs: clubChallengeMinuteMs,
      commonBookProgress: activeClubCommonBookProgress,
    });
  }, [
    cloudUser,
    activeClub,
    clubMembers,
    clubRankingsByUid,
    readingStreakSummary.todayKey,
    clubChallengeMinuteMs,
    activeClubCommonBookProgress,
  ]);

  const weeklyChallengeBonusClaimed = useMemo(() => {
    if (!activeClub || !activeClubWeeklyChallenge) return false;
    if (activeClubWeeklyChallenge.sourceMode === 'common_book' && activeClubCommonBook) {
      return hasClaimedClubCommonBookChallengeReward(
        saveData,
        activeClub.id,
        activeClubCommonBook.cycleId
      );
    }
    return hasClaimedClubWeeklyChallengeReward(
      saveData,
      activeClub.id,
      activeClubWeeklyChallenge.weekKey
    );
  }, [activeClub, activeClubWeeklyChallenge, activeClubCommonBook, saveData]);

  const handleClaimClubWeeklyChallengeBonus = useCallback(
    (options?: { manual?: boolean }) => {
      if (
        !cloudUser ||
        !activeClub ||
        activeClub.status !== 'active' ||
        !activeClubWeeklyChallenge
      ) {
        return;
      }
      // When a Livro em Comum is active, the single +2 steps chest reward is governed
      // strictly by the Livro em Comum cycle (no duplicate +4 steps award).
      if (activeClubWeeklyChallenge.sourceMode === 'common_book') {
        return;
      }
      if (!cloudReadyRef.current || cloudStatus === 'connecting' || cloudStatus === 'conflict' || cloudConflict) {
        return;
      }
      if (clubRankingSyncStatus !== 'live') {
        return;
      }
      if (!activeClubWeeklyChallenge.isCompleted || !activeClubWeeklyChallenge.currentUserContributed) {
        if (options?.manual) {
          showToast(
            'Leia e compartilhe minutos na semana para ganhar o bônus de +2 passos do baú.'
          );
        }
        return;
      }
      if (
        hasClaimedClubWeeklyChallengeReward(
          saveRef.current,
          activeClub.id,
          activeClubWeeklyChallenge.weekKey
        )
      ) {
        return;
      }
      if (isReadingModeLocked(saveRef.current)) {
        if (options?.manual) {
          showToast(
            'Modo Leitura ativo — pause a sessão para resgatar os +2 passos do clube.'
          );
        }
        return;
      }

      const { meta } = applySaveTransition(
        (prev) => {
          const res = claimClubWeeklyChallengeReward(prev, {
            clubId: activeClub.id,
            clubName: activeClub.name,
            weekKey: activeClubWeeklyChallenge.weekKey,
            isChallengeCompleted: activeClubWeeklyChallenge.isCompleted,
            playerContributedMinutes: activeClubWeeklyChallenge.currentUserWeeklyMinutes,
            playerContributed: activeClubWeeklyChallenge.currentUserContributed,
          });
          return {
            nextState: res.nextState,
            meta: {
              granted: res.granted,
              stepsAwarded: res.stepsAwarded,
            },
          };
        },
        { immediateCloudSync: true }
      );

      if (meta.granted) {
        soundFX.playFanfare();
        showToast(
          `Baú do clube aberto! Você ganhou +${meta.stepsAwarded} passos extras na trilha!`
        );
      }
    },
    [
      cloudUser,
      activeClub,
      activeClubWeeklyChallenge,
      cloudStatus,
      cloudConflict,
      clubRankingSyncStatus,
      applySaveTransition,
      showToast,
    ]
  );

  // Auto-credit the +2 steps weekly club challenge bonus in general_reading fallback mode
  // (when a Livro em Comum is active, the Livro em Comum auto-claim credits the single +2 steps)
  useEffect(() => {
    if (
      !cloudUser ||
      !cloudReadyRef.current ||
      cloudStatus === 'connecting' ||
      cloudStatus === 'conflict' ||
      cloudConflict ||
      !activeClub ||
      activeClub.status !== 'active' ||
      clubRankingSyncStatus !== 'live' ||
      isReadingModeLocked(saveData) ||
      !activeClubWeeklyChallenge ||
      activeClubWeeklyChallenge.sourceMode !== 'general_reading' ||
      !activeClubWeeklyChallenge.isCompleted ||
      !activeClubWeeklyChallenge.currentUserContributed ||
      weeklyChallengeBonusClaimed
    ) {
      return;
    }
    handleClaimClubWeeklyChallengeBonus();
  }, [
    cloudUser,
    cloudStatus,
    cloudConflict,
    activeClub,
    clubRankingSyncStatus,
    saveData,
    activeClubWeeklyChallenge,
    weeklyChallengeBonusClaimed,
    handleClaimClubWeeklyChallengeBonus,
  ]);

  // Keep non-contributor nudge defense-in-depth ref synchronized with active challenges
  const activeClubMemberContributionMap = useMemo(() => {
    if (!cloudUser || !activeClub || activeClub.status !== 'active') return {};
    return buildClubChallengeContributionMap({
      currentUserUid: cloudUser.uid,
      members: clubMembers,
      weeklyChallenge: activeClubWeeklyChallenge,
      commonBookProgress: activeClubCommonBookProgress,
    });
  }, [
    cloudUser,
    activeClub,
    clubMembers,
    activeClubWeeklyChallenge,
    activeClubCommonBookProgress,
  ]);
  activeClubContributionMapRef.current = activeClubMemberContributionMap;

  // Lightweight Club Book Reactions ("Amei" / "Quero!") — derived from already-subscribed sharedBooks (0 extra reads)
  const [reactingBookKey, setReactingBookKey] = useState<string | null>(null);

  const clubBookReactionsByBookId = useMemo(() => {
    if (!activeClub || activeClub.status !== 'active') return {};
    const activeUids = clubMembers
      .filter((m) => m.status === 'active')
      .map((m) => m.uid);
    return summarizeClubBookReactionsByBookId({
      sharedBooks: clubSharedBooks,
      activeMemberUids: activeUids,
      currentUserUid: cloudUser?.uid,
    });
  }, [activeClub, clubMembers, clubSharedBooks, cloudUser?.uid]);

  const handleToggleClubBookReaction = useCallback(
    async (book: ClubSharedBook, reactionType: ClubBookReactionType) => {
      const user = cloudUserRef.current;
      const clubId = activeClubIdRef.current;
      if (!user || !clubId || reactingBookKey !== null) return;

      const summary = clubBookReactionsByBookId[book.id];
      const currentlyActive =
        reactionType === 'love'
          ? Boolean(summary?.currentUserLoved)
          : Boolean(summary?.currentUserWanted);

      const key = `${book.id}:${reactionType}`;
      setReactingBookKey(key);
      try {
        const res = await toggleClubBookReaction({
          clubId,
          reactorUid: user.uid,
          reactorNickname:
            (ownClubMember?.nickname || saveRef.current.profile.name).trim() ||
            'Leitor',
          reactorPawnId: ownClubMember?.pawnId || saveRef.current.profile.pawnId,
          reactorColorHex: playerColorHex,
          targetBook: book,
          reactionType,
          currentlyActive,
        });
        if (res.status === 'added') {
          soundFX.playChime();
        } else if (
          res.status === 'forbidden' ||
          res.status === 'unauthenticated' ||
          res.status === 'invalid'
        ) {
          if (res.message) showToast(res.message);
        }
      } catch {
        showToast('Não foi possível registrar sua reação agora. Tente novamente.');
      } finally {
        setReactingBookKey(null);
      }
    },
    [
      reactingBookKey,
      clubBookReactionsByBookId,
      ownClubMember?.nickname,
      ownClubMember?.pawnId,
      playerColorHex,
      showToast,
    ]
  );

  const commonBookBonusClaimed = useMemo(() => {
    if (!activeClub || !activeClubCommonBook) return false;
    return hasClaimedClubCommonBookChallengeReward(
      saveData,
      activeClub.id,
      activeClubCommonBook.cycleId
    );
  }, [activeClub, activeClubCommonBook, saveData]);

  const handleClaimClubCommonBookBonus = useCallback(
    (options?: { manual?: boolean }) => {
      if (
        !cloudUser ||
        !activeClub ||
        activeClub.status !== 'active' ||
        !activeClubCommonBook ||
        !activeClubCommonBookProgress
      ) {
        return;
      }
      if (
        !cloudReadyRef.current ||
        cloudStatus === 'connecting' ||
        cloudStatus === 'conflict' ||
        cloudConflict
      ) {
        return;
      }
      if (clubSharedBooksSyncStatus !== 'live') {
        return;
      }
      if (
        !activeClubCommonBookProgress.isCompleted ||
        !activeClubCommonBookProgress.currentUserContributed
      ) {
        if (options?.manual) {
          showToast(
            'Registre páginas ou uma sessão válida (10+ min) no Livro em Comum para desbloquear os +2 passos.'
          );
        }
        return;
      }
      if (
        hasClaimedClubCommonBookChallengeReward(
          saveRef.current,
          activeClub.id,
          activeClubCommonBook.cycleId
        )
      ) {
        return;
      }
      if (isReadingModeLocked(saveRef.current)) {
        if (options?.manual) {
          showToast(
            'Modo Leitura ativo — pause a sessão para resgatar os +2 passos do Livro em Comum.'
          );
        }
        return;
      }

      const { meta } = applySaveTransition(
        (prev) => {
          const res = claimClubCommonBookChallengeReward(prev, {
            clubId: activeClub.id,
            clubName: activeClub.name,
            cycleId: activeClubCommonBook.cycleId,
            bookTitle: activeClubCommonBook.title,
            isChallengeCompleted: activeClubCommonBookProgress.isCompleted,
            playerContributedPages: activeClubCommonBookProgress.currentUserPages,
            playerValidSessions: activeClubCommonBookProgress.currentUserValidSessions,
          });
          return {
            nextState: res.nextState,
            meta: {
              granted: res.granted,
              stepsAwarded: res.stepsAwarded,
            },
          };
        },
        { immediateCloudSync: true }
      );

      if (meta.granted) {
        soundFX.playFanfare();
        showToast(
          `Baú do Livro em Comum aberto! Você ganhou +${meta.stepsAwarded} passos extras na trilha!`
        );
      }
    },
    [
      cloudUser,
      activeClub,
      activeClubCommonBook,
      activeClubCommonBookProgress,
      cloudStatus,
      cloudConflict,
      clubSharedBooksSyncStatus,
      applySaveTransition,
      showToast,
    ]
  );

  // Auto-credit +2 steps for Livro em Comum strictly for contributing members when cloud & club sync are live
  useEffect(() => {
    if (
      !cloudUser ||
      !cloudReadyRef.current ||
      cloudStatus === 'connecting' ||
      cloudStatus === 'conflict' ||
      cloudConflict ||
      !activeClub ||
      activeClub.status !== 'active' ||
      clubSharedBooksSyncStatus !== 'live' ||
      isReadingModeLocked(saveData) ||
      !activeClubCommonBookProgress ||
      !activeClubCommonBookProgress.isCompleted ||
      !activeClubCommonBookProgress.currentUserContributed ||
      commonBookBonusClaimed
    ) {
      return;
    }
    handleClaimClubCommonBookBonus();
  }, [
    cloudUser,
    cloudStatus,
    cloudConflict,
    activeClub,
    clubSharedBooksSyncStatus,
    saveData,
    activeClubCommonBookProgress,
    commonBookBonusClaimed,
    handleClaimClubCommonBookBonus,
  ]);

  const handleSaveClubCommonBook = useCallback(
    async (
      input: ClubCommonBookInput,
      options?: {
        preserveCycleId?: string | null;
        promoteSuggestionDocId?: string | null;
      }
    ): Promise<boolean> => {
      if (!cloudUser || !activeClub || activeClub.status !== 'active') return false;
      setCommonBookBusy(true);
      try {
        const res = await setClubCommonBookAsFounder({
          clubId: activeClub.id,
          founderUid: activeClub.founderUid,
          actorUid: cloudUser.uid,
          actorNickname: saveRef.current.profile.name || 'Fundador',
          actorPawnId: saveRef.current.profile.pawnId,
          input,
          existingClubDocs: clubSharedBooksRef.current,
          preserveCycleId: options?.preserveCycleId ?? null,
          promoteSuggestionDocId: options?.promoteSuggestionDocId ?? null,
        });
        if (res.status === 'saved') {
          showToast(`Livro em Comum atualizado: "${input.title.trim()}"!`);
          return true;
        }
        showToast(res.message);
        return false;
      } catch (err) {
        showToast(formatClubErrorForUser(err));
        return false;
      } finally {
        setCommonBookBusy(false);
      }
    },
    [cloudUser, activeClub, showToast]
  );

  const handleClearClubCommonBook = useCallback(async (): Promise<boolean> => {
    if (!cloudUser || !activeClub || activeClub.status !== 'active') return false;
    setCommonBookBusy(true);
    try {
      const res = await clearClubCommonBookAsFounder({
        clubId: activeClub.id,
        founderUid: activeClub.founderUid,
        actorUid: cloudUser.uid,
        existingClubDocs: clubSharedBooksRef.current,
      });
      if (res.status === 'saved') {
        showToast('Livro em Comum encerrado.');
        return true;
      }
      showToast(res.message);
      return false;
    } catch (err) {
      showToast(formatClubErrorForUser(err));
      return false;
    } finally {
      setCommonBookBusy(false);
    }
  }, [cloudUser, activeClub, showToast]);

  const handleAddCommonBookSuggestion = useCallback(
    async (input: ClubCommonBookSuggestionInput): Promise<boolean> => {
      if (!cloudUser || !activeClub || activeClub.status !== 'active') return false;
      setCommonBookBusy(true);
      try {
        const res = await addClubCommonBookSuggestion({
          clubId: activeClub.id,
          memberUid: cloudUser.uid,
          memberNickname: saveRef.current.profile.name || 'Leitor',
          memberPawnId: saveRef.current.profile.pawnId,
          input,
          existingClubDocs: clubSharedBooksRef.current,
        });
        if (res.status === 'saved') {
          showToast(`Sugestão enviada: "${input.title.trim()}"!`);
          return true;
        }
        showToast(res.message);
        return false;
      } catch (err) {
        showToast(formatClubErrorForUser(err));
        return false;
      } finally {
        setCommonBookBusy(false);
      }
    },
    [cloudUser, activeClub, showToast]
  );

  const handleDeleteCommonBookSuggestion = useCallback(
    async (suggestion: ClubCommonBookSuggestion): Promise<boolean> => {
      if (!cloudUser || !activeClub || activeClub.status !== 'active') return false;
      setCommonBookBusy(true);
      try {
        const res = await deleteClubCommonBookSuggestion({
          clubId: activeClub.id,
          suggestionDocId: suggestion.docId,
          suggestionOwnerUid: suggestion.suggestedByUid,
          founderUid: activeClub.founderUid,
          actorUid: cloudUser.uid,
        });
        if (res.status === 'saved') {
          showToast('Sugestão removida.');
          return true;
        }
        showToast(res.message);
        return false;
      } catch (err) {
        showToast(formatClubErrorForUser(err));
        return false;
      } finally {
        setCommonBookBusy(false);
      }
    },
    [cloudUser, activeClub, showToast]
  );

  const handleAddCommonBookToShelf = useCallback(
    (commonBook: ClubCommonBook) => {
      if (isReadingModeLocked(saveRef.current)) {
        showToast(
          'Modo Leitura ativo — pause a sessão para adicionar livros à Estante.'
        );
        return;
      }
      commitState((prev) =>
        addBook(prev, {
          title: commonBook.title,
          author: commonBook.author,
          genre: commonBook.genre || 'Literatura',
          totalPages: commonBook.targetPages,
          format: commonBook.format,
          coverUrl: commonBook.coverUrl,
          status: 'reading',
          personalReward: '',
          sharedWithClub: false,
        })
      );
      showToast(`"${commonBook.title}" adicionado à sua Estante Virtual!`);
    },
    [commitState, showToast]
  );

  // Etapa S2: Deterministic own ranking summary (reuses readingStreak + board.totalSteps)
  const ownRankingSnapshot = useMemo(
    () =>
      buildSharedRankingSnapshotFromSave({
        saveData,
        archivedSessions: archivedReadingSessions,
        protectedDateKeys: getProtectedStreakDateKeys(coinWallet),
        timeZone: playerTimeZone,
        nowMs,
      }),
    [saveData, archivedReadingSessions, coinWallet, playerTimeZone, nowMs]
  );

  // Publish own ranking summary ONLY when opted in and individual cloud save is confirmed
  useEffect(() => {
    if (!cloudUser || !activeClub || activeClub.status !== 'active') return;
    if (!ownShareClubRankings) {
      lastPublishedClubRankingRef.current = null;
      queuedClubRankingRef.current = null;
      clearPendingClubRankingSync(cloudUser.uid, activeClub.id);
      return;
    }
    if (cloudStatus !== 'synced' || !cloudReadyRef.current) return;

    enqueueClubRankingPublish(ownRankingSnapshot);
  }, [
    cloudUser,
    activeClub,
    ownShareClubRankings,
    cloudStatus,
    cloudRevision,
    ownRankingSnapshot,
    enqueueClubRankingPublish,
  ]);

  // Retry any offline-queued ranking publish when browser connectivity returns
  useEffect(() => {
    const handleOnlineRankingRetry = () => {
      const user = cloudUserRef.current;
      const clubId = activeClubIdRef.current;
      if (
        user &&
        cloudReadyRef.current &&
        clubId &&
        ownShareClubRankingsRef.current
      ) {
        const pendingRanking = loadPendingClubRankingSync(user.uid, clubId);
        if (pendingRanking) {
          enqueueClubRankingPublish(ownRankingSnapshot, { force: true });
        }
      }
    };
    window.addEventListener('online', handleOnlineRankingRetry);
    return () => {
      window.removeEventListener('online', handleOnlineRankingRetry);
    };
  }, [ownRankingSnapshot, enqueueClubRankingPublish]);

  const activeMission = saveData.activeMission;
  const readingModeLocked = isReadingModeLocked(saveData);
  const isFreeReadingActive = isFreeReadingMission(activeMission);
  const elapsedMs = activeMission
    ? computeMissionElapsedMs(activeMission, nowMs)
    : 0;
  const remainingMs = activeMission
    ? getMissionRemainingMs(
        activeMission,
        saveData.profile.demoSpeedTimer,
        nowMs
      )
    : 0;
  const targetMs = activeMission
    ? getMissionTargetMs(activeMission, saveData.profile.demoSpeedTimer)
    : 0;
  const normalizedDaily = normalizeDailyProgress(saveData.dailyProgress);
  const dailyQuotaRemaining = Math.max(
    0,
    saveData.profile.dailyQuickMissionLimit -
      normalizedDaily.rewardedQuickMissionsCount
  );

  // Dismiss temporary modals while Focused Reading Mode overlay is active (without forcing screen to 'board')
  useEffect(() => {
    if (readingModeLocked) {
      setRouletteModalOpen(false);
      setFreeReadingModalOpen(false);
      setChronicleModalOpen(false);
    }
  }, [readingModeLocked]);

  // Gentle bell once when active Roulette countdown finishes
  useEffect(() => {
    if (
      activeMission &&
      !isFreeReadingActive &&
      activeMission.status === 'running' &&
      remainingMs <= 0 &&
      timerBellPlayedForId !== activeMission.id
    ) {
      setTimerBellPlayedForId(activeMission.id);
      soundFX.playFanfare();
    }
  }, [activeMission, isFreeReadingActive, remainingMs, timerBellPlayedForId]);

  // Chime on each Leitura Livre milestone crossing (fanfare at 115 min cap)
  useEffect(() => {
    if (
      !activeMission ||
      !isFreeReadingActive ||
      activeMission.status !== 'running'
    ) {
      return;
    }
    const progress = evaluateFreeReadingProgress(
      elapsedMs,
      Boolean(activeMission.isDemoMode || saveData.profile.demoSpeedTimer)
    );
    const prev = lastFreeReadingMilestoneRef.current;
    if (!prev || prev.missionId !== activeMission.id) {
      lastFreeReadingMilestoneRef.current = {
        missionId: activeMission.id,
        minutes: progress.achievedMilestoneMinutes,
      };
      return;
    }
    if (progress.achievedMilestoneMinutes > prev.minutes) {
      lastFreeReadingMilestoneRef.current = {
        missionId: activeMission.id,
        minutes: progress.achievedMilestoneMinutes,
      };
      if (progress.cappedAtMax) {
        soundFX.playFanfare();
      } else {
        soundFX.playChime();
      }
    }
  }, [
    activeMission,
    isFreeReadingActive,
    elapsedMs,
    saveData.profile.demoSpeedTimer,
  ]);

  const formattedTimer = activeMission
    ? isFreeReadingActive
      ? formatStopwatchMs(elapsedMs)
      : formatClockMs(remainingMs)
    : null;
  const isMissionTimerFinished = Boolean(
    activeMission && !isFreeReadingActive && remainingMs <= 0
  );

  const resetScrollToTop = useCallback(() => {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      try {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      } catch {
        window.scrollTo(0, 0);
      }
    }
    if (typeof document !== 'undefined') {
      if (document.scrollingElement) {
        document.scrollingElement.scrollTop = 0;
      }
      if (document.documentElement) {
        document.documentElement.scrollTop = 0;
      }
      if (document.body) {
        document.body.scrollTop = 0;
      }
    }
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, []);

  useLayoutEffect(() => {
    if (skipNextScrollResetRef.current) {
      skipNextScrollResetRef.current = false;
      return;
    }
    resetScrollToTop();
  }, [currentScreen, challengesTab, clubSectionRequest?.nonce, resetScrollToTop]);

  const handleNavigate = useCallback(
    (screen: ScreenId) => {
      if (isReadingModeLocked(saveRef.current)) {
        showToast(
          'Modo Leitura ativo — pause ou finalize a sessão antes de mudar de tela.'
        );
        return;
      }
      if (screen === 'bingo' || screen === 'epics') {
        setChallengesTab('bingo');
      }
      const normalizedTarget: ScreenId =
        screen === 'epics' ? 'challenges' : screen;
      if (
        isSecondaryAdventureScreen(normalizedTarget) &&
        !isSecondaryAdventureScreen(currentScreenRef.current)
      ) {
        setReturnScreen(currentScreenRef.current);
      } else if (!isSecondaryAdventureScreen(normalizedTarget)) {
        setReturnScreen(null);
      }
      setClubSectionRequest(null);
      if (normalizedTarget === 'shop') {
        setCoinShopOpen(false);
      }
      if (screen === 'board') {
        skipNextScrollResetRef.current = true;
        setFocusTileRequest(null);
        setJourneyEntryNonce((prev) => prev + 1);
        setCurrentScreen('board');
        return;
      }
      setCurrentScreen(normalizedTarget);
      resetScrollToTop();
    },
    [showToast, resetScrollToTop]
  );

  const handleOpenClubRhythm = useCallback(() => {
    if (isReadingModeLocked(saveRef.current)) {
      showToast(
        'Modo Leitura ativo — pause ou finalize a sessão antes de mudar de tela.'
      );
      return;
    }
    setClubSectionRequest({ section: 'rhythm', nonce: Date.now() });
    setCurrentScreen('club');
    resetScrollToTop();
  }, [showToast, resetScrollToTop]);

  const handleTapReadCenter = useCallback(() => {
    const dest = resolveReadButtonDestination(saveRef.current.activeMission);
    setRouletteModalOpen(false);
    setFreeReadingModalOpen(false);
    if (dest === 'reading_mode') {
      // ReadingModeView overlay is already mounted while running — never reset or duplicate
      return;
    }
    setClubSectionRequest(null);
    if (dest === 'timer_paused' || dest === 'timer_ready') {
      setCurrentScreen('timer');
      resetScrollToTop();
      return;
    }
    // Idle "Ler": show the Journey board directly with overlaid action buttons & entry auto-focus
    skipNextScrollResetRef.current = true;
    setFocusTileRequest(null);
    setJourneyEntryNonce((prev) => prev + 1);
    setCurrentScreen('board');
  }, [resetScrollToTop]);

  const navAlertStats = useMemo(() => {
    const markedBingoCount = saveData.bingo.cells.filter((c) => c.marked).length;
    const readyBingoCount = saveData.bingo.cells.filter(
      (c) => !c.marked && c.eligible
    ).length;
    const unclaimedRewardsCount = saveData.personalRewards.filter(
      (r) => r.unlocked && !r.claimed
    ).length;

    return {
      markedBingoCount,
      readyBingoCount,
      activeEpicsCount: 0,
      eligibleEpicsCount: 0,
      challengesAlertCount: readyBingoCount,
      collectionAlertCount: unclaimedRewardsCount,
    };
  }, [saveData.bingo.cells, saveData.personalRewards]);

  const handleCreateShelfCollection = useCallback(
    (name: string, options?: { initialBookId?: string }) => {
      if (!canUseShelfCollections(planTierRef.current)) {
        handleOpenPremiumModal('library_collections');
        return { ok: false, error: 'Coleções personalizadas são exclusivas do Plano Premium.' };
      }
      const result = createShelfCollection(libraryExtrasRef.current, name, options);
      if (result.ok) {
        commitLibraryExtras(result.state);
        showToast(`Coleção "${result.collection?.name ?? name}" criada!`);
      }
      return { ok: result.ok, error: result.error };
    },
    [commitLibraryExtras, handleOpenPremiumModal, showToast]
  );

  const handleRenameShelfCollection = useCallback(
    (collectionId: string, nextName: string) => {
      if (!canUseShelfCollections(planTierRef.current)) {
        handleOpenPremiumModal('library_collections');
        return { ok: false, error: 'Coleções personalizadas são exclusivas do Plano Premium.' };
      }
      const result = renameShelfCollection(
        libraryExtrasRef.current,
        collectionId,
        nextName
      );
      if (result.ok) {
        commitLibraryExtras(result.state);
        showToast(`Coleção renomeada para "${result.collection?.name ?? nextName}".`);
      }
      return { ok: result.ok, error: result.error };
    },
    [commitLibraryExtras, handleOpenPremiumModal, showToast]
  );

  const handleDeleteShelfCollection = useCallback(
    (collectionId: string) => {
      if (!canUseShelfCollections(planTierRef.current)) {
        handleOpenPremiumModal('library_collections');
        return;
      }
      const next = deleteShelfCollection(libraryExtrasRef.current, collectionId);
      if (next !== libraryExtrasRef.current) {
        commitLibraryExtras(next);
        showToast('Coleção removida. Seus livros continuam na estante.');
      }
    },
    [commitLibraryExtras, handleOpenPremiumModal, showToast]
  );

  const handleToggleBookCollection = useCallback(
    (collectionId: string, bookId: string) => {
      if (!canUseShelfCollections(planTierRef.current)) {
        handleOpenPremiumModal('library_collections');
        return;
      }
      const next = toggleBookInCollection(
        libraryExtrasRef.current,
        collectionId,
        bookId
      );
      if (next !== libraryExtrasRef.current) {
        commitLibraryExtras(next);
      }
    },
    [commitLibraryExtras, handleOpenPremiumModal]
  );

  const handleAddReadingNote = useCallback(
    (
      bookId: string,
      input: { kind: ReadingNoteKind; text: string; page?: number | null }
    ) => {
      if (!canUseReadingNotes(planTierRef.current)) {
        handleOpenPremiumModal('reading_notes');
        return { ok: false, error: 'Notas de leitura são exclusivas do Plano Premium.' };
      }
      const result = addBookReadingNote(libraryExtrasRef.current, {
        bookId,
        kind: input.kind,
        text: input.text,
        page: input.page,
      });
      if (result.ok) {
        commitLibraryExtras(result.state);
        showToast(
          input.kind === 'quote'
            ? 'Citação salva nas notas do livro.'
            : 'Impressão salva nas notas do livro.'
        );
      }
      return { ok: result.ok, error: result.error };
    },
    [commitLibraryExtras, handleOpenPremiumModal, showToast]
  );

  const handleUpdateReadingNote = useCallback(
    (
      bookId: string,
      noteId: string,
      patch: { kind: ReadingNoteKind; text: string; page?: number | null }
    ) => {
      if (!canUseReadingNotes(planTierRef.current)) {
        handleOpenPremiumModal('reading_notes');
        return { ok: false, error: 'Notas de leitura são exclusivas do Plano Premium.' };
      }
      const result = updateBookReadingNote(
        libraryExtrasRef.current,
        bookId,
        noteId,
        patch
      );
      if (result.ok) {
        commitLibraryExtras(result.state);
        showToast('Nota de leitura atualizada.');
      }
      return { ok: result.ok, error: result.error };
    },
    [commitLibraryExtras, handleOpenPremiumModal, showToast]
  );

  const handleDeleteReadingNote = useCallback(
    (bookId: string, noteId: string) => {
      if (!canUseReadingNotes(planTierRef.current)) {
        handleOpenPremiumModal('reading_notes');
        return;
      }
      const next = deleteBookReadingNote(libraryExtrasRef.current, bookId, noteId);
      if (next !== libraryExtrasRef.current) {
        commitLibraryExtras(next);
        showToast('Nota removida.');
      }
    },
    [commitLibraryExtras, handleOpenPremiumModal, showToast]
  );

  const currentMascotMood = useMemo(
    () =>
      deriveMascotMood({
        activeMission,
        isMissionTimerFinished,
        streakSummary: readingStreakSummary,
        isCelebratingModalOpen: Boolean(
          missionReceipt || bookCelebration || replayCelebration
        ),
        hasPendingBoardEvent: saveData.board.pendingEvents.length > 0,
        incomingNudgesCount: activeIncomingNudges.length,
      }),
    [
      activeMission,
      isMissionTimerFinished,
      readingStreakSummary,
      missionReceipt,
      bookCelebration,
      replayCelebration,
      saveData.board.pendingEvents.length,
      activeIncomingNudges.length,
    ]
  );

  useEffect(() => {
    applyDynamicFavicon(currentMascotMood);
  }, [currentMascotMood]);

  const [themeMode, setThemeMode] = useState<ThemeMode>(() =>
    resolveInitialTheme()
  );

  useEffect(() => {
    applyThemeToDocument(themeMode);
  }, [themeMode]);

  const handleSelectTheme = useCallback((nextTheme: ThemeMode) => {
    setThemeMode(nextTheme);
    saveThemePreference(nextTheme);
    applyThemeToDocument(nextTheme);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setThemeMode((prev) => {
      const next = toggleThemeMode(prev);
      saveThemePreference(next);
      applyThemeToDocument(next);
      return next;
    });
  }, []);

  if (!saveData.onboarded || (showEntryGate && !cloudUser)) {
    return (
      <>
        <OnboardingView
          key={showEntryGate ? 'gate' : 'onboard'}
          themeMode={themeMode}
          onToggleTheme={handleToggleTheme}
          cloudUser={cloudUser}
          authBusy={authBusy}
          cloudConnecting={cloudStatus === 'connecting'}
          allowGoogleSetup={explicitGoogleSetup}
          authError={cloudError}
          showRedirectFallback={showRedirectFallback}
          hasPendingClubInvite={Boolean(pendingInviteToken)}
          hasExistingLocalSave={saveData.onboarded}
          existingLocalPlayerName={saveData.profile.name}
          planTier={planEntitlement.tier}
          onRequestPremium={handleOpenPremiumModal}
          onSignInGoogle={handleSignInGoogle}
          onSignInGoogleForSetup={handleSignInGoogleForSetup}
          onSignInGoogleRedirect={handleSignInGoogleRedirect}
          onSignOutGoogle={handleSignOutGoogle}
          onContinueLocal={() => {
            setShowEntryGate(false);
            setCurrentScreen('board');
          }}
          onComplete={(input) => {
            const safeInput = {
              ...input,
              pawnId: sanitizePawnIdForPlan(
                input.pawnId,
                planTierRef.current,
                'owl'
              ),
            };
            explicitGoogleSetupRef.current = false;
            setExplicitGoogleSetup(false);
            const pendingDraft = loadPreLoginReadingDraft();
            const importedDraftBox: {
              summary: {
                applied: boolean;
                qualifiedForStreak: boolean;
                effectiveMinutes: number;
              } | null;
            } = { summary: null };
            commitState(
              (prev) => {
                const onboarded = completeOnboarding(prev, safeInput);
                if (!pendingDraft) return onboarded;
                const applied = applyPreLoginReadingDraftToSave(
                  onboarded,
                  pendingDraft,
                  {
                    timeZone: getPersistedPlayerTimeZone(onboarded.profile.id),
                  }
                );
                importedDraftBox.summary = {
                  applied: applied.applied,
                  qualifiedForStreak: applied.qualifiedForStreak,
                  effectiveMinutes: applied.effectiveMinutes,
                };
                return applied.nextState;
              },
              {
                immediateCloudSync: true,
              }
            );
            if (pendingDraft) {
              clearPreLoginReadingDraft();
            }
            setShowEntryGate(false);
            soundFX.playFanfare();
            if (importedDraftBox.summary?.applied) {
              showToast(
                importedDraftBox.summary.qualifiedForStreak
                  ? `Leitura inicial de ${importedDraftBox.summary.effectiveMinutes} min importada para sua jornada!`
                  : 'Sua leitura inicial foi registrada na sua jornada!'
              );
            }
            if (pendingInviteToken) {
              setCurrentScreen('club');
            } else {
              skipNextScrollResetRef.current = true;
              setFocusTileRequest(null);
              setJourneyEntryNonce((prev) => prev + 1);
              setCurrentScreen('board');
            }
          }}
        />
        <PremiumFeatureModal
          isOpen={premiumModalState.open}
          onClose={handleClosePremiumModal}
          entitlement={planEntitlement}
          cloudUser={cloudUser}
          highlightedFeature={premiumModalState.feature}
          contextLabel={premiumModalState.contextLabel}
        />
        {toastMsg && (
          <div className="fixed bottom-5 right-3 sm:right-5 z-[60] max-w-[calc(100vw-1.5rem)] sm:max-w-sm cardstock-panel-sm rounded-xl px-4 py-3 bg-[#f8d35c] text-[#231915] flex items-center gap-2.5 text-xs sm:text-sm font-bold">
            <Sparkles className="w-4 h-4 text-[#d63628] shrink-0 dark:text-[#FF8A7A]" />
            <span>{toastMsg}</span>
          </div>
        )}
        {cloudConflict && (
          <CloudConflictModal
            conflict={cloudConflict}
            busy={authBusy}
            errorMsg={cloudError}
            diagnostic={cloudDiagnostic}
            onImportOrMerge={handleResolveImportOrMerge}
            onUseCloudOnly={handleResolveUseCloudOnly}
            onConfirmForceReset={handleConfirmForceReset}
            onCancelSignOut={handleSignOutGoogle}
          />
        )}
      </>
    );
  }

  const handleSpinRoulette = (): ActiveMission => {
    if (isReadingModeLocked(saveRef.current) && saveRef.current.activeMission) {
      showToast('Modo Leitura ativo — pause ou conclua a sessão atual primeiro.');
      return saveRef.current.activeMission;
    }
    const { meta } = applySaveTransition((prev) => {
      const res = spinMissionRoulette(prev);
      return { nextState: res.nextState, meta: res.mission };
    });
    return meta;
  };

  const handlePaidRerollRoulette = (): ActiveMission | null => {
    if (isReadingModeLocked(saveRef.current)) {
      showToast('Modo Leitura ativo — pause ou conclua a sessão atual primeiro.');
      return null;
    }
    const spendRes = purchaseRouletteReroll(coinWalletRef.current);
    if (!spendRes.ok) {
      showToast(spendRes.error ?? 'Saldo insuficiente para re-rolar a Roleta.');
      return null;
    }
    commitCoinWallet(spendRes.nextWallet);
    const { meta } = applySaveTransition((prev) => {
      const base =
        prev.activeMission?.status === 'ready'
          ? discardReadyMission(prev)
          : prev;
      const res = spinMissionRoulette(base);
      return { nextState: res.nextState, meta: res.mission };
    });
    showToast(
      `-${COIN_SHOP_CONFIG.rouletteRerollCost} moedas · Nova missão sorteada!`
    );
    return meta;
  };

  const handleBuyRouletteRerollFromShop = () => {
    const drawn = handlePaidRerollRoulette();
    if (!drawn) return;
    setCoinShopOpen(false);
    setRouletteModalOpen(true);
  };

  const handleBuyStreakFreeze = () => {
    const res = purchaseStreakFreeze(coinWalletRef.current);
    if (!res.ok) {
      showToast(res.error ?? 'Não foi possível guardar congelamento.');
      return;
    }
    commitCoinWallet(res.nextWallet);
    soundFX.playChime();
    showToast(
      `Congelamento guardado (${res.nextWallet.freezeStock}/${COIN_SHOP_CONFIG.streakFreezeMaxStock})!`
    );
  };

  const handleBuyNextSessionBoost = () => {
    const res = purchaseNextSessionBoost(coinWalletRef.current, {
      todayKey: readingStreakSummary.todayKey,
    });
    if (!res.ok) {
      showToast(res.error ?? 'Não foi possível ativar o impulso.');
      return;
    }
    commitCoinWallet(res.nextWallet);
    soundFX.playChime();
    showToast(
      'Impulso ativado! Você ganhará +1 passo extra na sua próxima sessão válida (10+ min).'
    );
  };

  const handleBuyStreakRescue24h = () => {
    const rescueNowMs = Date.now();
    const res = purchaseStreakRescue24h(coinWalletRef.current, {
      missionHistory: saveRef.current.missionHistory,
      archivedSessions: archivedReadingSessionsRef.current,
      timeZone: playerTimeZone,
      nowMs: rescueNowMs,
    });
    if (!res.ok) {
      showToast(res.error ?? 'Resgate de ofensiva indisponível no momento.');
      return;
    }
    const reconciledAfterRescue = reconcileCoinWalletWithSave({
      wallet: res.nextWallet,
      saveData: saveRef.current,
      archivedSessions: archivedReadingSessionsRef.current,
      timeZone: playerTimeZone,
      nowMs: rescueNowMs,
    });
    commitCoinWallet(reconciledAfterRescue.nextWallet);
    soundFX.playFanfare();
    const rescuedDateText = res.rescuedDateKey
      ? ` (${formatDateKeyPtBr(res.rescuedDateKey)})`
      : '';
    showToast(`Ofensiva resgatada com sucesso${rescuedDateText}!`);
  };

  const ownReferralCode = cloudUser
    ? friendDirectoryEntry?.friendCode ??
      generateDeterministicFriendCode(cloudUser.uid)
    : null;

  const ownReferralInviteUrl = ownReferralCode
    ? buildReferralInviteUrl(
        ownReferralCode,
        typeof window !== 'undefined' && window.location?.origin
          ? window.location.origin
          : undefined
      )
    : null;

  const safeInitialReferralCode =
    resolveSafePrefillReferralCode(pendingReferralCode, ownReferralCode) || null;

  const handleCopyReferralCode = async () => {
    if (!ownReferralCode) return;
    try {
      await navigator.clipboard.writeText(ownReferralCode);
      showToast(`Código ${ownReferralCode} copiado!`);
    } catch {
      showToast(`Seu código de indicação: ${ownReferralCode}`);
    }
  };

  const handleCopyReferralLink = async () => {
    if (!ownReferralInviteUrl) return;
    try {
      await navigator.clipboard.writeText(ownReferralInviteUrl);
      showToast('Link de convite copiado!');
    } catch {
      showToast(`Seu link de convite: ${ownReferralInviteUrl}`);
    }
  };

  const handleShareReferralCode = async () => {
    if (!ownReferralCode) return;
    const appOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : undefined;
    const shareText = buildReferralShareMessage(ownReferralCode, appOrigin);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Convite Lendora',
          text: shareText,
          ...(ownReferralInviteUrl ? { url: ownReferralInviteUrl } : {}),
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      showToast('Mensagem de convite copiada para compartilhar!');
    } catch {
      showToast(`Compartilhe seu código: ${ownReferralCode}`);
    }
  };

  const handleCheckFriendReferrals = async () => {
    if (!cloudUser) {
      showToast('Entre com sua conta Google para verificar convites.');
      return;
    }
    if (referralCheckBusy) return;
    setReferralCheckBusy(true);
    try {
      const checkRes = await checkQualifiedFriendReferralsOnDemand(
        cloudUser.uid
      );
      setReferralStatusSummary({
        qualifiedCount: checkRes.qualifiedCount,
        pendingCount: checkRes.pendingCount,
        checkedAtIso: checkRes.checkedAtIso,
      });

      const reconciled = reconcileFriendReferralMilestones(
        coinWalletRef.current,
        checkRes.qualifiedCount,
        {
          friendNicknames: checkRes.qualifiedNicknames,
        }
      );

      if (reconciled.totalCoinsAwarded > 0) {
        commitCoinWallet(reconciled.nextWallet);
        soundFX.playFanfare();
        showToast(
          `+${reconciled.totalCoinsAwarded} moedas creditadas por indicação de amigos leitores!`
        );
      } else if (checkRes.qualifiedCount > 0) {
        showToast(
          `Convites verificados: ${checkRes.qualifiedCount} amigo(s) ativo(s) já contabilizado(s).`
        );
      } else if (checkRes.pendingCount > 0) {
        showToast(
          `${checkRes.pendingCount} amigo(s) vinculado(s) aguardando concluir 1 sessão de 10+ min.`
        );
      } else {
        showToast(
          'Nenhum convite validado ainda. Compartilhe seu código e peça para concluírem 10+ min de leitura!'
        );
      }
    } catch {
      showToast('Não foi possível verificar convites agora. Tente novamente.');
    } finally {
      setReferralCheckBusy(false);
    }
  };

  const handleRegisterFriendReferralCode = async (
    rawCode: string
  ): Promise<{ ok: boolean; message: string }> => {
    if (!cloudUser) {
      return {
        ok: false,
        message: 'Entre com sua conta Google para vincular um código.',
      };
    }
    if (referralLinkBusy) {
      return {
        ok: false,
        message: 'Aguarde a vinculação anterior concluir.',
      };
    }
    setReferralLinkBusy(true);
    try {
      const result = await registerFriendReferralByCode({
        referredUid: cloudUser.uid,
        referredNickname: saveRef.current.profile.name,
        referralCode: rawCode,
        missionHistory: saveRef.current.missionHistory,
      });
      if (result.record) {
        setOwnReferralLink({
          referralCode: result.record.referralCode,
          status: result.record.status,
        });
        setPendingReferralCode(null);
        clearPendingReferralCode();
      }
      if (result.ok) {
        soundFX.playChime();
        showToast('Código de indicação vinculado!');
      }
      return { ok: result.ok, message: result.message };
    } finally {
      setReferralLinkBusy(false);
    }
  };

  const handleAcceptChallengeChest = (chestId: string) => {
    const chest = getChallengeChestById(chestId);
    const res = acceptChallengeChest(coinWalletRef.current, {
      chestId,
      board: saveRef.current.board,
      nowMs: Date.now(),
    });
    if (!res.ok) {
      showToast(res.error ?? 'Não foi possível ativar este baú de desafio.');
      return;
    }
    commitCoinWallet(res.nextWallet);
    soundFX.playChime();
    if (chest) {
      showToast(
        `${chest.name} aceito! Conclua uma sessão válida de +${chest.minSessionMinutes} min para ganhar +${chest.rewardCoins} moedas extras.`
      );
    }
    if (!saveRef.current.activeMission) {
      handleOpenFreeReadingModal();
    }
  };

  const handleSkipChallengeChest = (chestId: string) => {
    const res = skipChallengeChest(coinWalletRef.current, {
      chestId,
      nowMs: Date.now(),
    });
    if (!res.ok) return;
    commitCoinWallet(res.nextWallet);
    showToast(
      'Baú pulado por agora — ele segue opcional e disponível na trilha quando quiser.'
    );
  };

  const handleClaimChallengeChest = (chestId: string) => {
    const chest = getChallengeChestById(chestId);
    const res = claimChallengeChestReward(coinWalletRef.current, {
      chestId,
      board: saveRef.current.board,
      missionHistory: saveRef.current.missionHistory,
      nowMs: Date.now(),
    });
    if (!res.opened) {
      showToast(res.error ?? 'Conclua o desafio de leitura para abrir este baú.');
      return;
    }
    commitCoinWallet(res.nextWallet);
    soundFX.playFanfare();
    showToast(
      `${chest?.name ?? 'Baú de Desafio'} aberto! +${res.coinsAwarded} moedas extras!`
    );
  };

  const handleBuyCosmetic = (id: CoinCosmeticId) => {
    const def = getCosmeticDefinition(id);
    if (
      def?.kind === 'pawn_color' &&
      !canUsePawnColorCustomization(planEntitlement.tier)
    ) {
      handleOpenPremiumModal('pawn_colors', def.name);
      return;
    }
    if (
      def?.requiresPremium &&
      !canUsePremiumAccessories(planEntitlement.tier)
    ) {
      handleOpenPremiumModal('premium_accessories', def.name);
      return;
    }
    const res = purchaseCoinCosmetic(coinWalletRef.current, id, {
      planTier: planEntitlement.tier,
    });
    if (!res.ok) {
      showToast(res.error ?? 'Não foi possível desbloquear este item.');
      return;
    }
    const persistedWallet = commitCoinWallet(res.nextWallet);
    if (def?.kind === 'pawn_color' && def.pawnId) {
      const nextColors = getEquippedPawnColorVariants(
        persistedWallet,
        def.pawnId,
        planEntitlement.tier
      );
      if (nextColors.length > 0) {
        preloadRecoloredMascot(
          resolveMascotImageSrc(def.pawnId),
          def.pawnId,
          nextColors
        );
      }
    }
    soundFX.playChime();
    showToast(
      def
        ? `"${def.name}" desbloqueado e equipado!`
        : 'Item colecionável desbloqueado e equipado!'
    );
  };

  const handleToggleEquipCosmetic = (id: CoinCosmeticId) => {
    const def = getCosmeticDefinition(id);
    if (
      def?.kind === 'pawn_color' &&
      !canUsePawnColorCustomization(planEntitlement.tier)
    ) {
      handleOpenPremiumModal('pawn_colors', def.name);
      return;
    }
    if (
      def?.requiresPremium &&
      !canUsePremiumAccessories(planEntitlement.tier)
    ) {
      handleOpenPremiumModal('premium_accessories', def.name);
      return;
    }
    const nextWallet = toggleEquipCoinCosmetic(coinWalletRef.current, id, {
      planTier: planEntitlement.tier,
    });
    const persistedWallet = commitCoinWallet(nextWallet);
    if (def?.kind === 'pawn_color' && def.pawnId) {
      const nextColors = getEquippedPawnColorVariants(
        persistedWallet,
        def.pawnId,
        planEntitlement.tier
      );
      if (nextColors.length > 0) {
        preloadRecoloredMascot(
          resolveMascotImageSrc(def.pawnId),
          def.pawnId,
          nextColors
        );
      }
    }
    soundFX.playChime();
  };

  const handleResetPawnColor = (targetPawnId: PawnId) => {
    if (!canUsePawnColorCustomization(planEntitlement.tier)) {
      handleOpenPremiumModal('pawn_colors');
      return;
    }
    const nextWallet = resetPawnDefaultColor(
      coinWalletRef.current,
      targetPawnId,
      { planTier: planEntitlement.tier }
    );
    if (nextWallet !== coinWalletRef.current) {
      commitCoinWallet(nextWallet);
      soundFX.playChime();
      showToast('Aparência padrão do personagem restaurada.');
    }
  };

  const handleStartMission = (bookId?: string) => {
    const clickNow = Date.now();
    commitState((prev) => startOrResumeMission(prev, bookId, clickNow), {
      immediateCloudSync: true,
    });
    setNowMs(clickNow);
    setRouletteModalOpen(false);
    skipNextScrollResetRef.current = true;
    setCurrentScreen('board');
  };

  const handleOpenRouletteModal = () => {
    if (isReadingModeLocked(saveRef.current)) {
      showToast(
        'Modo Leitura ativo — sua aventura continua quando a sessão terminar ou for pausada.'
      );
      return;
    }
    if (saveRef.current.activeMission?.status === 'paused') {
      setCurrentScreen('timer');
      return;
    }
    soundFX.playCardDraw();
    setFreeReadingModalOpen(false);
    setRouletteModalOpen(true);
  };

  const handleOpenFreeReadingModal = () => {
    if (isReadingModeLocked(saveRef.current)) {
      showToast(
        'Modo Leitura ativo — sua aventura continua quando a sessão terminar ou for pausada.'
      );
      return;
    }
    if (saveRef.current.activeMission?.status === 'paused') {
      setCurrentScreen('timer');
      return;
    }
    const defaultBook = pickDefaultBookIdForSession(
      saveRef.current.books,
      saveRef.current.activeMission
    );
    setFreeReadingBookId(defaultBook);
    setFreeReadingMilestonesOpen(false);
    setRouletteModalOpen(false);
    soundFX.playCardDraw();
    setFreeReadingModalOpen(true);
  };

  const handleStartFreeReading = (options?: {
    discardReadyRouletteFirst?: boolean;
    bookIdOverride?: string;
  }) => {
    const startNow = Date.now();
    const chosenBookId =
      options && 'bookIdOverride' in options
        ? options.bookIdOverride
        : freeReadingBookId || undefined;
    const { meta } = applySaveTransition(
      (prev) => {
        const base =
          options?.discardReadyRouletteFirst &&
          prev.activeMission?.status === 'ready'
            ? discardReadyMission(prev)
            : prev;
        const res = startFreeReadingSession(base, {
          bookId: chosenBookId,
          nowMs: startNow,
        });
        return {
          nextState: res.nextState,
          meta: { mission: res.mission, error: res.error },
        };
      },
      { immediateCloudSync: true }
    );

    if (meta.error || !meta.mission) {
      showToast(meta.error ?? 'Não foi possível iniciar a Leitura Livre.');
      return;
    }

    lastFreeReadingMilestoneRef.current = {
      missionId: meta.mission.id,
      minutes: 0,
    };
    setNowMs(startNow);
    setFreeReadingModalOpen(false);
    skipNextScrollResetRef.current = true;
    setCurrentScreen('board');
  };

  const handleOpenChronicleModal = () => {
    if (isReadingModeLocked(saveRef.current)) {
      return;
    }
    setChronicleModalOpen(true);
  };

  const handleFocusJourneyTile = (
    tileIndex: number,
    lapNumber?: number | null
  ) => {
    if (isReadingModeLocked(saveRef.current)) {
      showToast('Modo Leitura ativo — pause a sessão para inspecionar o mapa.');
      return;
    }
    setChronicleModalOpen(false);
    skipNextScrollResetRef.current = true;
    setCurrentScreen('board');
    setFocusTileRequest({
      tileIndex,
      lapNumber: lapNumber ?? null,
      nonce: Date.now(),
    });
  };

  const handleMarkBingoCell = (cellId: string, bookId?: string) => {
    if (isReadingModeLocked(saveRef.current)) {
      showToast('Modo Leitura ativo — pause a sessão para carimbar o Bingo.');
      return { stepsEarned: 0, newLinesCount: 0, completedFullCard: false };
    }
    const { prevState, nextState, meta } = applySaveTransition(
      (prev) => {
        const res = markBingoCell(prev, cellId, bookId);
        return {
          nextState: res.nextState,
          meta: {
            stepsEarned: res.stepsEarned,
            newLinesCount: res.newLinesCount,
            completedFullCard: res.completedFullCard,
          },
        };
      },
      { immediateCloudSync: true }
    );
    const wasMarkedBefore = prevState.bingo.cells.find((c) => c.id === cellId)?.marked;
    const isMarkedNow = nextState.bingo.cells.find((c) => c.id === cellId)?.marked;
    const cellNewlyMarked = !wasMarkedBefore && Boolean(isMarkedNow);

    const bingoCoinsEarned =
      meta.newLinesCount * COIN_REWARDS_CONFIG.bingoLineCoins +
      (meta.completedFullCard ? COIN_REWARDS_CONFIG.bingoFullCardCoins : 0);

    if (bingoCoinsEarned > 0 || meta.stepsEarned > 0) {
      soundFX.playFanfare();
      if (meta.completedFullCard) {
        showToast(
          `Cartela do Bingo concluída! +${bingoCoinsEarned} moedas no cofre!`
        );
      } else if (meta.newLinesCount > 0) {
        showToast(
          `${meta.newLinesCount === 1 ? 'Linha fechada no Bingo' : `${meta.newLinesCount} linhas fechadas no Bingo`}! +${bingoCoinsEarned} moedas no cofre!`
        );
      } else if (meta.stepsEarned > 0) {
        showToast(
          `Bingo carimbado! +${meta.stepsEarned} ${
            meta.stepsEarned === 1 ? 'casa' : 'casas'
          } no tabuleiro!`
        );
      }
    } else if (cellNewlyMarked) {
      soundFX.playChime();
      showToast(
        `Casa carimbada no Bingo! Feche uma linha para ganhar +${COIN_REWARDS_CONFIG.bingoLineCoins} moedas.`
      );
    }
    return meta;
  };

  const handleToggleClaimReward = (rewardId: string) => {
    if (isReadingModeLocked(saveRef.current)) {
      showToast('Modo Leitura ativo — pause a sessão para resgatar prêmios.');
      return;
    }
    commitState((prev) => toggleClaimPersonalReward(prev, rewardId));
  };

  const handleSaveChallengeForLater = () => {
    commitState((prev) => saveChallengeOfferForLater(prev));
    showToast('Desafio guardado na casa — você pode carimbá-lo quando cumprir!');
  };

  const handleIgnoreChallengeOffer = () => {
    commitState((prev) => ignoreChallengeOffer(prev));
  };

  const handleDismissChallengeOffer = () => {
    commitState((prev) => dismissPendingChallengeOffer(prev));
  };

  const handlePauseMission = () => {
    const pauseNow = Date.now();
    commitState((prev) => pauseActiveMission(prev, pauseNow), {
      immediateCloudSync: true,
    });
    setNowMs(pauseNow);
    setCurrentScreen('timer');
    showToast('Sessão pausada — retome ou finalize quando quiser.');
  };

  const handleAssignBookToMission = (bookId?: string) => {
    if (isReadingModeLocked(saveRef.current)) {
      showToast('Pause a leitura para trocar o livro vinculado.');
      return;
    }
    commitState((prev) => assignBookToActiveMission(prev, bookId));
  };

  const handleToggleSound = (enabled: boolean) => {
    commitState((prev) => updatePlayerProfile(prev, { soundEnabled: enabled }));
  };

  const handleDiscardReadyMission = () => {
    if (isReadingModeLocked(saveRef.current)) {
      showToast('Modo Leitura ativo — pause ou interrompa a sessão em andamento.');
      return;
    }
    const { prevState, nextState } = commitState((prev) =>
      discardReadyMission(prev)
    );
    if (prevState.activeMission && !nextState.activeMission) {
      if (currentScreen === 'timer') {
        skipNextScrollResetRef.current = true;
        setFocusTileRequest(null);
        setJourneyEntryNonce((prev) => prev + 1);
        setCurrentScreen('board');
      }
      showToast('Missão descartada sem penalidade.');
    }
  };

  const handleAcceptEpic = (epicId: string): { error?: string } => {
    if (isReadingModeLocked(saveRef.current)) {
      const msg =
        'Modo Leitura ativo — pause ou conclua a sessão para aceitar missões épicas.';
      showToast(msg);
      return { error: msg };
    }
    const { meta } = applySaveTransition((prev) => {
      const res = acceptEpicMission(prev, epicId);
      return { nextState: res.nextState, meta: { error: res.error } };
    });
    if (!meta.error) {
      soundFX.playCardDraw();
      showToast('Carta épica aceita no seu grimório!');
    }
    return meta;
  };

  const handleCompleteMission = (options?: {
    earlyExitWithoutReward?: boolean;
  }) => {
    const completionNow = Date.now();
    const activeTz = getPersistedPlayerTimeZone(saveRef.current.profile.id);
    let appliedBoostMissionId: string | null = null;
    const { prevState, nextState, meta } = applySaveTransition(
      (prev) => {
        const res = completeActiveMissionWithReceipt(prev, {
          earlyExitWithoutReward: options?.earlyExitWithoutReward,
          nowMs: completionNow,
          timeZone: activeTz,
        });

        let finalState = res.nextState;
        let finalReceipt = res.receipt;

        if (
          finalReceipt &&
          !finalReceipt.isDemoMode &&
          !finalReceipt.endedEarlyWithoutReward &&
          coinWalletRef.current.activeNextSessionBoost
        ) {
          const boostRes = grantBoardReward(finalState, {
            operationId: `coin_boost_step:${finalReceipt.missionId}`,
            source: 'mission',
            sourceId: finalReceipt.missionId,
            title: 'Impulso de Moedas (+1 passo)',
            steps: COIN_SHOP_CONFIG.nextSessionBoostSteps,
          });
          if (boostRes.granted && boostRes.stepsAwarded > 0) {
            appliedBoostMissionId = finalReceipt.missionId;
            finalState = boostRes.nextState;
            finalReceipt = {
              ...finalReceipt,
              stepsEarned: finalReceipt.stepsEarned + boostRes.stepsAwarded,
            };
          }
        }

        return { nextState: finalState, meta: finalReceipt };
      },
      { immediateCloudSync: true }
    );

    // Session below 10 min explicitly discarded via early exit
    if (!meta && prevState.activeMission && !nextState.activeMission) {
      setNowMs(completionNow);
      skipNextScrollResetRef.current = true;
      setFocusTileRequest(null);
      setJourneyEntryNonce((prev) => prev + 1);
      setCurrentScreen('board');
      showToast('Sessão descartada (menos de 10 minutos).');
      return;
    }

    // Guard: engine refused completion (e.g., normal submit before target elapsed)
    if (!meta || (nextState.activeMission && prevState.activeMission)) {
      showToast('Aguarde o cronômetro zerar ou escolha encerrar antes do tempo.');
      return;
    }

    if (appliedBoostMissionId) {
      const consumeRes = consumeNextSessionBoostForMission(
        coinWalletRef.current,
        {
          missionId: appliedBoostMissionId,
          isValidSession: true,
        }
      );
      if (consumeRes.consumed) {
        commitCoinWallet(consumeRes.nextWallet);
      }
    }

    setNowMs(completionNow);
    setMissionReceipt(meta);

    if (
      cloudUser &&
      !meta.isDemoMode &&
      !meta.endedEarlyWithoutReward &&
      loadLocalReferralLinkStatus(cloudUser.uid) === 'linked'
    ) {
      void markOwnReferralQualifiedIfEligible({
        referredUid: cloudUser.uid,
        missionHistory: nextState.missionHistory,
      }).then((qualRes) => {
        if (qualRes.qualifiedNow && qualRes.record) {
          setOwnReferralLink({
            referralCode: qualRes.record.referralCode,
            status: 'qualified',
          });
        }
      });
    }

    if (meta.stepsEarned > 0) {
      soundFX.playFanfare();
    } else {
      soundFX.playChime();
    }

    if (meta.newlyEligibleBingoPrompts.length > 0) {
      showToast(
        `Bingo pronto para carimbar: ${meta.newlyEligibleBingoPrompts[0]}`
      );
    } else if (appliedBoostMissionId) {
      showToast('Impulso aplicado: +1 passo extra nesta sessão!');
    }
  };

  const handleSavePostMissionPage = (params: {
    missionId: string;
    bookId: string;
    newPage: number;
  }) => {
    const { meta } = applySaveTransition((prev) => {
      const res = applyPostMissionBookPage(prev, params);
      return {
        nextState: res.nextState,
        meta: {
          updated: res.updated,
          reachedLastPage: res.reachedLastPage,
          newlyEligibleBingoPrompts: res.newlyEligibleBingoPrompts,
        },
      };
    });

    if (meta.updated) {
      soundFX.playChime();
      setMissionReceipt((cur) =>
        cur && cur.missionId === params.missionId
          ? {
              ...cur,
              pageUpdateSubmitted: true,
              updatedToPage: params.newPage,
              newlyEligibleBingoPrompts: Array.from(
                new Set([
                  ...cur.newlyEligibleBingoPrompts,
                  ...meta.newlyEligibleBingoPrompts,
                ])
              ),
            }
          : cur
      );
      if (meta.newlyEligibleBingoPrompts.length > 0) {
        showToast(
          `Bingo pronto para carimbar: ${meta.newlyEligibleBingoPrompts[0]}`
        );
      }
    }

    return meta;
  };

  const handleCompleteBook = (bookId: string) => {
    if (isReadingModeLocked(saveRef.current)) {
      showToast('Modo Leitura ativo — pause a sessão para concluir livros.');
      return;
    }
    const { prevState, meta } = applySaveTransition(
      (prev) => {
        const res = completeBookWithDetails(prev, bookId);
        return { nextState: res.nextState, meta: res.celebration };
      },
      { immediateCloudSync: true }
    );

    if (meta) {
      soundFX.playFanfare();
      setBookCelebration(meta);
      if (meta.newlyEligibleBingoPrompts.length > 0) {
        showToast(
          `Bingo pronto para carimbar: ${meta.newlyEligibleBingoPrompts[0]}`
        );
      }
    } else if (
      prevState.books.find((b) => b.id === bookId)?.completionRewardClaimed
    ) {
      showToast('A recompensa deste livro já foi concedida anteriormente.');
    }
  };

  const handleDeleteBook = (bookId: string) => {
    if (isReadingModeLocked(saveRef.current)) {
      showToast('Modo Leitura ativo — pause a sessão para gerenciar a estante.');
      return;
    }
    const { prevState, nextState } = applySaveTransition((prev) => ({
      nextState: deleteBook(prev, bookId),
      meta: undefined,
    }));
    if (nextState.books.length === prevState.books.length) {
      showToast(
        'Livros concluídos ou com recompensa épica não podem ser removidos.'
      );
      return;
    }
    const prunedExtras = pruneRemovedBookFromExtras(libraryExtrasRef.current, bookId);
    if (prunedExtras !== libraryExtrasRef.current) {
      commitLibraryExtras(prunedExtras);
    }
  };

  const renderBingoScreen = () => (
    <BingoView
      bingo={saveData.bingo}
      books={saveData.books}
      onMarkCell={handleMarkBingoCell}
      onNewRound={() => {
        if (isReadingModeLocked(saveRef.current)) {
          const msg = 'Modo Leitura ativo — pause a sessão para sortear nova cartela.';
          showToast(msg);
          return { error: msg };
        }
        const { meta } = applySaveTransition((prev) => {
          const res = startNewBingoRound(prev);
          return {
            nextState: res.nextState,
            meta: { error: res.error },
          };
        });
        if (!meta.error) {
          soundFX.playCardDraw();
          showToast('Nova cartela 4×4 sorteada!');
        }
        return meta;
      }}
    />
  );

  const showChallengesHub =
    currentScreen === 'challenges' ||
    currentScreen === 'bingo' ||
    currentScreen === 'epics';

  const activeMissionBook = activeMission?.bookId
    ? saveData.books.find((b) => b.id === activeMission.bookId)
    : undefined;

  return (
    <MascotColorProvider
      equippedPawnColors={
        canUsePawnColorCustomization(planEntitlement.tier)
          ? coinWallet.equippedPawnColors
          : undefined
      }
      equippedFrameId={coinWallet.equippedFrameId}
      equippedAccessoryId={getEquippedAccessoryForPlan(
        coinWallet,
        planEntitlement.tier
      )}
      mascotMood={currentMascotMood}
    >
    <div className="min-h-screen lendora-canvas flex flex-col lg:flex-row">
      {/* Mobile / Tablet Compact Top Bar (< 1024px) */}
      <TopNav
        currentScreen={currentScreen}
        onNavigate={handleNavigate}
        onTapReadCenter={handleTapReadCenter}
        activeMission={activeMission}
        formattedTimer={formattedTimer}
        isMissionTimerFinished={isMissionTimerFinished}
        profile={saveData.profile}
        clubNudgeCount={activeIncomingNudges.length}
        cloudStatus={cloudStatus}
        cloudErrorCode={cloudDiagnostic?.firebaseCode ?? null}
        coinBalance={coinWallet.balance}
        onOpenCoinShop={() => handleNavigate('shop')}
        themeMode={themeMode}
        onToggleTheme={handleToggleTheme}
      />

      {/* Desktop Left Sticky Navigation Sidebar (>= 1024px) */}
      <DesktopSidebarNav
        currentScreen={currentScreen}
        onNavigate={handleNavigate}
        onTapReadCenter={handleTapReadCenter}
        onOpenRoulette={handleOpenRouletteModal}
        profile={saveData.profile}
        activeMission={activeMission}
        formattedTimer={formattedTimer}
        isMissionTimerFinished={isMissionTimerFinished}
        friendsAlertCount={friendsNavAlertCount}
        clubAlertCount={(pendingInviteToken ? 1 : 0) + activeIncomingNudges.length}
        clubNudgeCount={activeIncomingNudges.length}
        challengesAlertCount={navAlertStats.challengesAlertCount}
        collectionAlertCount={navAlertStats.collectionAlertCount}
        cloudUser={cloudUser}
        cloudStatus={cloudStatus}
        cloudErrorCode={cloudDiagnostic?.firebaseCode ?? null}
        coinBalance={coinWallet.balance}
        activeBoost={coinWallet.activeNextSessionBoost}
        freezeStock={coinWallet.freezeStock}
        onOpenCoinShop={() => handleNavigate('shop')}
        themeMode={themeMode}
        onToggleTheme={handleToggleTheme}
      />

      {/* Non-blocking Toast Banner */}
      {toastMsg && (
        <div className="fixed bottom-20 lg:bottom-5 right-3 sm:right-5 z-[60] max-w-[calc(100vw-1.5rem)] sm:max-w-sm rounded-xl border-2 border-[#231B15] shadow-[0_3px_0_#231B15] dark:shadow-[0_3px_0_#080B09] px-4 py-3 bg-[#F5CE52] text-[#231B15] flex items-center gap-2.5 text-xs sm:text-sm font-bold dark:border-[#231B15]">
          <Sparkles className="w-4 h-4 text-[#D63B27] shrink-0 dark:text-[#FF8A7A]" />
          <span>{toastMsg}</span>
        </div>
      )}

      <main
        ref={mainRef}
        className="flex-1 min-w-0 bg-[#FAF5E8] text-[#231B15] dark:bg-[#121714] dark:text-[#F5EFE1] pb-24 lg:pb-10"
      >
        {/* Editorial In-App Club Nudge Reminder (visible outside Club whenever not actively reading) */}
        {!readingModeLocked &&
          activeIncomingNudges.length > 0 &&
          currentScreen !== 'club' && (
            <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 pt-3.5">
              <ClubNudgeBanner
                nudges={activeIncomingNudges}
                members={resolvedClubMembers}
                clubName={activeClub?.name ?? null}
                onStartReading={handleReadFromClubNudge}
                onDismiss={handleDismissClubNudges}
              />
            </div>
          )}

        {currentScreen === 'board' && (
          <div className="w-full max-w-[1180px] mx-auto lg:px-8 lg:pt-0 lg:pb-6 flex justify-center items-start gap-6 xl:gap-8">
            {/* Central Vertical Journey Column (single persistent instance across all viewports) */}
            <div className="w-full max-w-xl min-w-0">
              <JourneyView
                saveData={saveData}
                formattedTimer={formattedTimer}
                elapsedMs={elapsedMs}
                isMissionTimerFinished={isMissionTimerFinished}
                settledSteps={settledBoard.steps}
                settledTile={settledBoard.tile}
                suppressEventModal={Boolean(missionReceipt || bookCelebration)}
                activeClub={activeClub}
                clubSyncStatus={clubSyncStatus}
                ownSharingEnabled={ownShareBoardPosition}
                otherPlayers={journeyExplorerMarkers}
                focusTileRequest={focusTileRequest}
                journeyEntryNonce={journeyEntryNonce}
                streakSummary={readingStreakSummary}
                coinWallet={coinWallet}
                onAcceptChallengeChest={handleAcceptChallengeChest}
                onSkipChallengeChest={handleSkipChallengeChest}
                onClaimChallengeChest={handleClaimChallengeChest}
                onBoardSettled={handleBoardSettled}
                onNavigate={handleNavigate}
                onOpenClubRhythm={handleOpenClubRhythm}
                onOpenRoulette={handleOpenRouletteModal}
                onOpenFreeReading={handleOpenFreeReadingModal}
                onOpenChronicle={handleOpenChronicleModal}
                onDismissEvent={(eventId) =>
                  commitState((prev) => dismissBoardEvent(prev, eventId))
                }
                onMarkBingoCell={handleMarkBingoCell}
                onSaveChallengeForLater={handleSaveChallengeForLater}
                onIgnoreChallengeOffer={handleIgnoreChallengeOffer}
                onDismissChallengeOffer={handleDismissChallengeOffer}
                onToggleClaimReward={handleToggleClaimReward}
              />
            </div>

            {/* Right Desktop Adventure Info Column (collapses gracefully below 1280px) */}
            <div className="hidden xl:block sticky top-4 pt-4 self-start">
              <JourneySidePanel
                saveData={saveData}
                formattedTimer={formattedTimer}
                elapsedMs={elapsedMs}
                isMissionTimerFinished={isMissionTimerFinished}
                activeClub={activeClub}
                clubSyncStatus={clubSyncStatus}
                ownSharingEnabled={ownShareBoardPosition}
                otherPlayers={journeyExplorerMarkers}
                onNavigate={handleNavigate}
                onOpenRoulette={handleOpenRouletteModal}
                onOpenFreeReading={handleOpenFreeReadingModal}
                onOpenChronicle={handleOpenChronicleModal}
                onFocusTile={handleFocusJourneyTile}
              />
            </div>
          </div>
        )}

        {currentScreen === 'roulette' && (
          <div className="px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
            <RouletteWheel
              activeMission={activeMission}
              isMissionTimerFinished={isMissionTimerFinished}
              books={saveData.books}
              dailyCount={saveData.dailyProgress.rewardedQuickMissionsCount}
              dailyLimit={saveData.profile.dailyQuickMissionLimit}
              coinBalance={coinWallet.balance}
              onSpinResult={handleSpinRoulette}
              onPaidRerollRoulette={handlePaidRerollRoulette}
              onOpenCoinShop={() => setCoinShopOpen(true)}
              onStartMission={handleStartMission}
              onAssignBook={handleAssignBookToMission}
              onOpenTimer={() => handleNavigate('timer')}
              onNavigateToLibrary={() => handleNavigate('library')}
              onDiscardMission={handleDiscardReadyMission}
            />
          </div>
        )}

        {currentScreen === 'timer' && (
          <TimerView
            activeMission={activeMission}
            remainingMs={remainingMs}
            elapsedMs={elapsedMs}
            targetMs={targetMs}
            dailyCount={normalizedDaily.rewardedQuickMissionsCount}
            dailyLimit={saveData.profile.dailyQuickMissionLimit}
            dailyQuotaRemaining={dailyQuotaRemaining}
            books={saveData.books}
            demoSpeedTimer={saveData.profile.demoSpeedTimer}
            streakSummary={readingStreakSummary}
            pawnId={saveData.profile.pawnId}
            onStartFreeReadingDirect={(bookId) =>
              handleStartFreeReading({ bookIdOverride: bookId })
            }
            onOpenRoulette={handleOpenRouletteModal}
            onStartOrResume={(bookId) => {
              const clickNow = Date.now();
              commitState((prev) => startOrResumeMission(prev, bookId, clickNow), {
                immediateCloudSync: true,
              });
              setNowMs(clickNow);
            }}
            onPause={handlePauseMission}
            onAssignBook={handleAssignBookToMission}
            onComplete={handleCompleteMission}
            onDiscardReadyMission={handleDiscardReadyMission}
            onAbandon={() => {
              commitState((prev) => abandonActiveMission(prev), {
                immediateCloudSync: true,
              });
              skipNextScrollResetRef.current = true;
              setFocusTileRequest(null);
              setJourneyEntryNonce((prev) => prev + 1);
              setCurrentScreen('board');
              showToast('Sessão descartada sem registro no histórico.');
            }}
            onNavigate={handleNavigate}
          />
        )}

        {currentScreen === 'library' && (
          <LibraryView
            books={saveData.books}
            epicMissions={saveData.epicMissions}
            missionHistory={saveData.missionHistory}
            activeMission={saveData.activeMission}
            personalRewards={saveData.personalRewards}
            rewardLedger={saveData.rewardLedger}
            adventureLog={saveData.adventureLog}
            isReadingLocked={isReadingModeLocked(saveData)}
            hasActiveClub={Boolean(activeClub && activeClub.status === 'active')}
            activeClubName={activeClub?.name ?? null}
            bookReactionsByBookId={receivedBookReactionsByBookId}
            initialOpenedBookId={pendingOpenLibraryBookId}
            onClearInitialOpenedBookId={() => setPendingOpenLibraryBookId(null)}
            planTier={planEntitlement.tier}
            collections={libraryExtras.collections}
            bookNotesByBookId={libraryExtras.notesByBookId}
            onCreateCollection={handleCreateShelfCollection}
            onRenameCollection={handleRenameShelfCollection}
            onDeleteCollection={handleDeleteShelfCollection}
            onToggleBookCollection={handleToggleBookCollection}
            onAddReadingNote={handleAddReadingNote}
            onUpdateReadingNote={handleUpdateReadingNote}
            onDeleteReadingNote={handleDeleteReadingNote}
            onRequestPremium={handleOpenPremiumModal}
            onAddBook={(input) => {
              if (isReadingModeLocked(saveRef.current)) {
                showToast('Modo Leitura ativo — pause a sessão para cadastrar livros.');
                return;
              }
              const { prevState, nextState } = commitState((prev) =>
                addBook(prev, input)
              );
              if (input.status === 'completed') {
                showToast(
                  `"${input.title}" adicionado ao acervo como Lido (sem pontuação).`
                );
                return;
              }
              soundFX.playChime();
              const newPrompts = getNewlyEligiblePrompts(prevState, nextState);
              if (newPrompts.length > 0) {
                showToast(`Bingo pronto para carimbar: ${newPrompts[0]}`);
              } else {
                showToast(`"${input.title}" colocado na estante!`);
              }
            }}
            onUpdateBook={(bookId, patch) => {
              if (isReadingModeLocked(saveRef.current)) {
                showToast('Modo Leitura ativo — pause a sessão para editar livros.');
                return;
              }
              const { prevState, nextState } = commitState((prev) =>
                updateBook(prev, bookId, patch)
              );
              const newPrompts = getNewlyEligiblePrompts(prevState, nextState);
              if (newPrompts.length > 0) {
                soundFX.playChime();
                showToast(`Bingo pronto para carimbar: ${newPrompts[0]}`);
              }
            }}
            onCompleteBook={handleCompleteBook}
            onDeleteBook={handleDeleteBook}
          />
        )}

        {showChallengesHub && (() => {
          const backTarget = resolveReturnNavigation(
            returnScreen,
            Boolean(activeClub && activeClub.status === 'active')
          );
          return (
            <ChallengesHubView
              activeTab={challengesTab}
              onChangeTab={setChallengesTab}
              readyBingoCount={navAlertStats.readyBingoCount}
              markedBingoCount={navAlertStats.markedBingoCount}
              bingoContent={renderBingoScreen()}
              onBack={() => handleNavigate(backTarget.targetScreen)}
              backLabel={backTarget.label}
            />
          );
        })()}

        {currentScreen === 'friends' && (
          <div className="min-h-full bg-[#FAF5E8] text-[#231B15] overflow-x-clip px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-24 sm:pb-20 lg:pb-14 dark:bg-[#121714] dark:text-[#F5EFE1]">
            <FriendsView
              cloudUser={cloudUser}
              playerNickname={saveData.profile.name}
              playerPawnId={sanitizePawnIdForPlan(
                saveData.profile.pawnId,
                planEntitlement.tier
              )}
              playerColorHex={playerColorHex}
              sharedBooksCount={ownSharedBooksCount}
              directoryEntry={friendDirectoryEntry}
              privacySettings={friendPrivacySettings}
              friendRequests={friendRequests}
              friendships={friendships}
              friendsProgressByUid={friendsProgressByUid}
              ownSocialReactions={ownSocialReactions}
              unreadSocialReactions={unreadSocialReactions}
              unreadSocialReactionsCount={unreadSocialReactionsCount}
              ownTrailSummary={{
                currentTile: saveData.board.currentTile,
                lapsCompleted: saveData.board.lapsCompleted,
                totalSteps: saveData.board.totalSteps,
                updatedAt: saveData.profile.updatedAt,
              }}
              onMarkReactionsSeen={handleMarkSocialReactionsSeen}
              onDismissReaction={handleDismissSocialReaction}
              onOpenBookFromReaction={(bookId) => {
                setPendingOpenLibraryBookId(bookId);
                handleNavigate('library');
              }}
              initialFriendCode={pendingFriendCode}
              onClearInitialFriendCode={() => setPendingFriendCode(null)}
              onUpdatePrivacySettings={handleUpdateFriendPrivacySettings}
              onSignInGoogle={handleSignInGoogle}
              onViewFriendOnBoard={handleFocusJourneyTile}
              onOpenLibrary={() => handleNavigate('library')}
              onOpenClubs={() => handleNavigate('club')}
              onToast={showToast}
            />
          </div>
        )}

        {currentScreen === 'shop' && (
          <div className="bg-[#FAF5E8] text-[#231B15] overflow-x-clip px-3 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-0 dark:bg-[#1B221E] dark:text-[#F5EFE1]">
            <CoinShopModal
              open={true}
              mode="page"
              onClose={() => handleNavigate('board')}
              wallet={coinWallet}
              profile={saveData.profile}
              planTier={planEntitlement.tier}
              todayKey={readingStreakSummary.todayKey}
              currentStreak={readingStreakSummary.currentStreak}
              isReadingLocked={readingModeLocked}
              rescueEligibility={streakRescueEligibility}
              onBuyRouletteReroll={handleBuyRouletteRerollFromShop}
              onBuyStreakFreeze={handleBuyStreakFreeze}
              onBuyNextSessionBoost={handleBuyNextSessionBoost}
              onBuyStreakRescue24h={handleBuyStreakRescue24h}
              onBuyCosmetic={handleBuyCosmetic}
              onToggleEquipCosmetic={handleToggleEquipCosmetic}
              onResetPawnColor={handleResetPawnColor}
              onRequestPremium={handleOpenPremiumModal}
            />
          </div>
        )}

        {currentScreen === 'club' && (
          <ClubView
            cloudUser={cloudUser}
            profile={saveData.profile}
            authBusy={authBusy}
            showRedirectFallback={showRedirectFallback}
            pendingInviteToken={pendingInviteToken}
            membership={clubMembership}
            membershipLoading={clubMembershipLoading}
            club={activeClub}
            clubLoading={activeClubLoading}
            userActiveClubs={userActiveClubs}
            switchingClubBusy={switchingClubBusy}
            onSwitchActiveClub={handleSwitchActiveClub}
            members={resolvedClubMembers}
            progressByUid={clubProgressByUid}
            clubSyncStatus={clubSyncStatus}
            ownSnapshot={ownSharedSnapshot}
            rankingsByUid={clubRankingsByUid}
            clubRankingSyncStatus={clubRankingSyncStatus}
            rankingTodayKey={readingStreakSummary.todayKey}
            rankingNowMs={nowMs}
            streakSummary={readingStreakSummary}
            sharedBooks={clubSharedBooks}
            clubSharedBooksSyncStatus={clubSharedBooksSyncStatus}
            ownSharedBooksCount={ownSharedBooksCount}
            clubStreamError={clubStreamError}
            onLocateExplorerOnBoard={handleFocusJourneyTile}
            onClearPendingInvite={handleClearPendingInvite}
            onSignInGoogle={handleSignInGoogle}
            onSignInGoogleRedirect={handleSignInGoogleRedirect}
            onNavigate={handleNavigate}
            challengesAlertCount={navAlertStats.challengesAlertCount}
            collectionAlertCount={navAlertStats.collectionAlertCount}
            incomingNudges={activeIncomingNudges}
            sentNudgedUidsToday={sentNudgedUidsToday}
            sendingNudgeUid={sendingNudgeUid}
            onSendClubNudge={handleSendClubNudge}
            onDismissClubNudges={handleDismissClubNudges}
            onReadFromClubNudge={handleReadFromClubNudge}
            weeklyChallengeBonusClaimed={weeklyChallengeBonusClaimed}
            onClaimWeeklyChallengeBonus={() =>
              handleClaimClubWeeklyChallengeBonus({ manual: true })
            }
            commonBook={activeClubCommonBook}
            commonBookProgress={activeClubCommonBookProgress}
            commonBookSuggestions={activeClubCommonBookSuggestions}
            commonBookBonusClaimed={commonBookBonusClaimed}
            commonBookBusy={commonBookBusy}
            onClaimCommonBookBonus={() =>
              handleClaimClubCommonBookBonus({ manual: true })
            }
            onSaveCommonBook={handleSaveClubCommonBook}
            onClearCommonBook={handleClearClubCommonBook}
            onAddCommonBookSuggestion={handleAddCommonBookSuggestion}
            onDeleteCommonBookSuggestion={handleDeleteCommonBookSuggestion}
            onAddCommonBookToShelf={handleAddCommonBookToShelf}
            ownBooks={saveData.books}
            bookReactionsByBookId={clubBookReactionsByBookId}
            reactingBookKey={reactingBookKey}
            onToggleBookReaction={handleToggleClubBookReaction}
            sectionRequest={clubSectionRequest}
            planTier={planEntitlement.tier}
            onRequestPremium={handleOpenPremiumModal}
            onToast={showToast}
          />
        )}

        {currentScreen === 'trophies' && (() => {
          const backTarget = resolveReturnNavigation(
            returnScreen,
            Boolean(activeClub && activeClub.status === 'active')
          );
          return (
            <TrophiesView
              saveData={saveData}
              streakSummary={readingStreakSummary}
              unlockedTrophies={saveData.unlockedTrophies}
              personalRewards={saveData.personalRewards}
              onToggleClaimReward={handleToggleClaimReward}
              onAddStandaloneReward={(title) => {
                if (isReadingModeLocked(saveRef.current)) {
                  showToast('Modo Leitura ativo — pause a sessão para adicionar prêmios.');
                  return;
                }
                commitState((prev) => addStandaloneReward(prev, title));
              }}
              onOpenCelebration={(event) => setReplayCelebration(event)}
              onBack={() => handleNavigate(backTarget.targetScreen)}
              backLabel={backTarget.label}
            />
          );
        })()}

        {currentScreen === 'profile' && (
          <ProfileView
            saveData={saveData}
            hasActiveMission={Boolean(saveData.activeMission)}
            hasPreDemoBackup={hasPreDemoBackup(saveData.profile.id)}
            themeMode={themeMode}
            onSelectTheme={handleSelectTheme}
            cloudUser={cloudUser}
            cloudStatus={cloudStatus}
            cloudError={cloudError}
            cloudDiagnostic={cloudDiagnostic}
            cloudRevision={cloudRevision}
            cloudMigratedFromLocal={cloudMigratedFromLocal}
            lastSyncedAt={lastSyncedAt}
            authBusy={authBusy}
            showRedirectFallback={showRedirectFallback}
            onSignInGoogle={handleSignInGoogle}
            onSignInGoogleRedirect={handleSignInGoogleRedirect}
            onSignOutGoogle={handleSignOutGoogle}
            onOpenEntryScreen={handleOpenEntryScreen}
            onRetryCloudSync={handleRetryCloudSync}
            onReloadFromCloud={handleReloadFromCloud}
            onOpenCloudImport={(initialJson) => {
              void handleOpenCloudImport(initialJson);
            }}
            onUpdateProfile={(patch) => {
              const current = saveRef.current;
              const tier = planTierRef.current;
              if (
                patch.pawnId !== undefined &&
                !isPawnUnlockedForPlan(patch.pawnId, tier)
              ) {
                handleOpenPremiumModal('premium_pawns');
                return;
              }
              const safePatch =
                patch.pawnId !== undefined
                  ? {
                      ...patch,
                      pawnId: sanitizePawnIdForPlan(patch.pawnId, tier, 'owl'),
                    }
                  : patch;
              if (safePatch.demoSpeedTimer && !current.profile.demoSpeedTimer) {
                savePreDemoBackup(current);
              }
              const { nextState } = commitState(
                (prev) => updatePlayerProfile(prev, safePatch),
                { immediateCloudSync: true }
              );
              soundFX.playChime();

              // Keep shared Adventure Club nickname & mascot in sync automatically
              const user = cloudUserRef.current;
              const clubId = activeClubIdRef.current;
              if (
                user &&
                clubId &&
                (safePatch.name !== undefined || safePatch.pawnId !== undefined)
              ) {
                void updateOwnMemberProfile({
                  clubId,
                  uid: user.uid,
                  nickname: nextState.profile.name,
                  pawnId: nextState.profile.pawnId,
                }).catch(() => {});
              }
            }}
            onRestorePreDemo={() => {
              const restored = restorePreDemoBackup(saveRef.current.profile.id);
              if (!restored) {
                showToast('Nenhum backup pré-demo disponível.');
                return;
              }
              if (
                cloudUserRef.current &&
                (restored.board.totalSteps < saveRef.current.board.totalSteps ||
                  restored.rewardLedger.length <
                    saveRef.current.rewardLedger.length ||
                  restored.processedOperationIds.length <
                    saveRef.current.processedOperationIds.length)
              ) {
                showToast(
                  'O backup pré-demo tem menos progresso que a nuvem. Saia da conta para restaurar apenas localmente ou use Reiniciar Aventura.'
                );
                return;
              }
              replaceSaveState(restored);
              soundFX.playFanfare();
              showToast('Progresso pré-demo restaurado com sucesso!');
            }}
            onImportSave={(jsonText) => {
              const parsed = parseImportedSave(jsonText);
              if (!parsed) return false;
              const targetSave = cloudUserRef.current
                ? mergeLocalAndCloudSaves(
                    saveRef.current,
                    parsed,
                    cloudUserRef.current.uid
                  )
                : parsed;
              replaceSaveState(targetSave);
              soundFX.playFanfare();
              setCurrentScreen('board');
              return true;
            }}
            onResetAdventure={() => {
              const activeId =
                cloudUserRef.current?.uid || saveRef.current.profile.id;
              const fresh = clearGameSave(activeId);
              setArchivedReadingSessions([]);
              commitCoinWallet(loadCoinWallet(activeId));
              replaceSaveState(fresh, { isReset: true });
              skipNextScrollResetRef.current = true;
              setFocusTileRequest(null);
              setJourneyEntryNonce((prev) => prev + 1);
              setCurrentScreen('board');
            }}
            streakSummary={readingStreakSummary}
            planEntitlement={planEntitlement}
            onRequestPremium={handleOpenPremiumModal}
            coinWallet={coinWallet}
            onOpenCoinShop={() => setCoinShopOpen(true)}
            onBuyCosmetic={handleBuyCosmetic}
            onToggleEquipCosmetic={handleToggleEquipCosmetic}
            onResetPawnColor={handleResetPawnColor}
            ownReferralCode={ownReferralCode}
            ownReferralInviteUrl={ownReferralInviteUrl}
            initialReferralCode={safeInitialReferralCode}
            referralCheckBusy={referralCheckBusy}
            referralLinkBusy={referralLinkBusy}
            referralStatusSummary={referralStatusSummary}
            ownReferralLink={ownReferralLink}
            onCheckReferrals={handleCheckFriendReferrals}
            onRegisterReferralCode={handleRegisterFriendReferralCode}
            onCopyReferralCode={handleCopyReferralCode}
            onCopyReferralLink={handleCopyReferralLink}
            onShareReferralCode={handleShareReferralCode}
            onNavigate={handleNavigate}
            onOpenClubRhythm={handleOpenClubRhythm}
            hasActiveClub={Boolean(activeClub && activeClub.status === 'active')}
            challengesAlertCount={navAlertStats.challengesAlertCount}
            collectionAlertCount={navAlertStats.collectionAlertCount}
          />
        )}
      </main>

      {/* Fixed Mobile Bottom Navigation Bar (< 1024px, hidden during Reading Mode) */}
      {!readingModeLocked && (
        <MobileBottomNav
          currentScreen={currentScreen}
          activeMission={activeMission}
          formattedTimer={formattedTimer}
          isMissionTimerFinished={isMissionTimerFinished}
          onNavigate={handleNavigate}
          onTapReadCenter={handleTapReadCenter}
          friendsAlertCount={friendsNavAlertCount}
          clubAlertCount={(pendingInviteToken ? 1 : 0) + activeIncomingNudges.length}
          clubNudgeCount={activeIncomingNudges.length}
          challengesAlertCount={navAlertStats.challengesAlertCount}
          collectionAlertCount={navAlertStats.collectionAlertCount}
        />
      )}

      {/* Unified Immersive Reading Mode (Mobile & Desktop when timer is running) */}
      {readingModeLocked && activeMission && formattedTimer && (
        <ReadingModeView
          saveData={saveData}
          activeMission={activeMission}
          formattedTimer={formattedTimer}
          remainingMs={remainingMs}
          elapsedMs={elapsedMs}
          targetMs={targetMs}
          dailyQuotaRemaining={dailyQuotaRemaining}
          isMissionTimerFinished={isMissionTimerFinished}
          onPauseMission={handlePauseMission}
          onCompleteMission={handleCompleteMission}
          onAbandonMission={() => {
            commitState((prev) => abandonActiveMission(prev), {
              immediateCloudSync: true,
            });
            skipNextScrollResetRef.current = true;
            setFocusTileRequest(null);
            setJourneyEntryNonce((prev) => prev + 1);
            setCurrentScreen('board');
            showToast('Sessão descartada (menos de 10 minutos).');
          }}
          onToggleSound={handleToggleSound}
        />
      )}

      {/* Leitura Livre Pre-Start Modal */}
      {freeReadingModalOpen && !readingModeLocked && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="free-reading-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setFreeReadingModalOpen(false);
            }
          }}
        >
          <div className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border-t-[3px] sm:border-[3px] border-[#231915] bg-[#fdf9ef] shadow-[0_-6px_24px_rgba(35,25,21,0.35)] pb-safe dark:border-[#64766B] dark:bg-[#1E2621]">
            <div className="sticky top-0 z-10 px-4 py-3 bg-[#187a4e] text-[#fdf9ef] border-b-2 border-[#231915] flex items-center justify-between gap-2 dark:border-[#64766B]">
              <div className="flex items-center gap-2 min-w-0">
                <Timer className="w-4 h-4 shrink-0" />
                <h2
                  id="free-reading-modal-title"
                  className="font-display text-base font-bold truncate"
                >
                  Leitura Livre
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setFreeReadingModalOpen(false)}
                aria-label="Fechar janela de Leitura Livre"
                className="min-w-[40px] min-h-[40px] rounded-xl border-2 border-[#231915] bg-[#fdf9ef] text-[#231915] flex items-center justify-center cursor-pointer dark:border-[#64766B] dark:bg-[#1E2621] dark:text-[#F5EFE1]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {activeMission?.status === 'ready' ? (
                <div className="p-4 rounded-xl border-2 border-[#b45309] bg-[#fff4cc] space-y-3 dark:bg-[#312814]">
                  <p className="text-sm font-bold text-[#231915] dark:text-[#F5EFE1]">
                    Você já tem uma missão da Roleta sorteada aguardando:
                  </p>
                  <p className="text-xs font-semibold text-[#554238] dark:text-[#C9C0AE]">
                    “{activeMission.title}” ({activeMission.durationMinutes}{' '}
                    min). Não é possível executar Roleta e Leitura Livre ao mesmo tempo.
                  </p>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFreeReadingModalOpen(false);
                        setRouletteModalOpen(true);
                      }}
                      className="w-full board-button bg-[#1f56d6] text-[#fdf9ef] px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Abrir Missão Sorteada
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleStartFreeReading({
                          discardReadyRouletteFirst: true,
                        })
                      }
                      className="w-full board-button bg-[#187a4e] text-[#fdf9ef] px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Descartar Roleta e Iniciar Leitura Livre
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* 1. Mode summary & daily quota */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#554238] tabular-nums dark:text-[#C9C0AE]">
                      <span>
                        Recompensadas hoje:{' '}
                        <strong className="text-[#231915] dark:text-[#F5EFE1]">
                          {normalizedDaily.rewardedQuickMissionsCount} /{' '}
                          {saveData.profile.dailyQuickMissionLimit}
                        </strong>
                      </span>
                      {dailyQuotaRemaining === 0 &&
                        !saveData.profile.demoSpeedTimer && (
                          <span className="text-[#b45309] font-bold dark:text-[#F7D463]">
                            Cota diária atingida (+0 casas)
                          </span>
                        )}
                      {saveData.profile.demoSpeedTimer && (
                        <span className="text-[#1f56d6] font-bold dark:text-[#82B7FF]">
                          Modo Demo (1 seg = 1 min)
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-[#554238] leading-snug dark:text-[#C9C0AE]">
                      Leia no seu ritmo com cronômetro progressivo e tela focada, sem distrações.
                    </p>
                  </div>

                  {/* 2. Shared Visual Book Selector */}
                  <ReadingBookSelector
                    books={saveData.books}
                    selectedBookId={freeReadingBookId}
                    onSelectBook={setFreeReadingBookId}
                    onNavigateToLibrary={() => {
                      setFreeReadingModalOpen(false);
                      handleNavigate('library');
                    }}
                    label="Livro desta sessão"
                    optionalHint="Opcional"
                    accent="green"
                  />

                  {/* 3. Dominant Primary Start CTA */}
                  <button
                    type="button"
                    onClick={() => handleStartFreeReading()}
                    className="w-full board-button bg-[#187a4e] text-[#fdf9ef] px-5 py-3.5 min-h-[52px] rounded-xl font-bold text-base flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d]"
                  >
                    <Play className="w-5 h-5 shrink-0" />
                    <span>Iniciar Leitura Livre</span>
                  </button>

                  {/* 4 & 5. Summarized Duration/Reward Info + Collapsible Milestones */}
                  <div className="pt-2.5 border-t border-[#231915]/15 space-y-2 dark:border-[#8FA396]/25">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] sm:text-xs font-semibold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                      <span>
                        Próxima meta:{' '}
                        <strong className="text-[#187a4e] dark:text-[#62D39A]">
                          {FREE_READING_MILESTONES[0].minutes}{' '}
                          {saveData.profile.demoSpeedTimer ? 'seg' : 'min'} → +
                          {FREE_READING_MILESTONES[0].rewardSteps} casa
                        </strong>
                      </span>
                      <span className="text-[#554238] dark:text-[#C9C0AE]">
                        Máximo:{' '}
                        <strong className="text-[#231915] dark:text-[#F5EFE1]">
                          {
                            FREE_READING_MILESTONES[
                              FREE_READING_MILESTONES.length - 1
                            ].minutes
                          }{' '}
                          {saveData.profile.demoSpeedTimer ? 'seg' : 'min'} → +
                          {
                            FREE_READING_MILESTONES[
                              FREE_READING_MILESTONES.length - 1
                            ].rewardSteps
                          }{' '}
                          casas
                        </strong>
                      </span>
                    </div>

                    <div aria-hidden="true" className="grid grid-cols-8 gap-1">
                      {FREE_READING_MILESTONES.map((ms, idx) => (
                        <div
                          key={ms.minutes}
                          className={`h-1.5 rounded-full ${
                            idx === 0 ? 'bg-[#187a4e]/75' : 'bg-[#e6d6b3]'
                          }`}
                        />
                      ))}
                    </div>

                    <button
                      type="button"
                      aria-expanded={freeReadingMilestonesOpen}
                      onClick={() =>
                        setFreeReadingMilestonesOpen((prev) => !prev)
                      }
                      className="w-full min-h-[34px] py-1 px-2 rounded-lg hover:bg-[#f9f1de] text-[11px] font-bold text-[#1f56d6] flex items-center justify-between gap-2 cursor-pointer transition-colors dark:hover:bg-[#2B3630] dark:text-[#82B7FF]"
                    >
                      <span>
                        {freeReadingMilestonesOpen
                          ? 'Ocultar os 8 marcos'
                          : 'Ver todos os 8 marcos'}
                      </span>
                      {freeReadingMilestonesOpen ? (
                        <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      )}
                    </button>

                    {freeReadingMilestonesOpen && (
                      <div className="space-y-2 pt-1">
                        <div className="grid grid-cols-4 gap-1.5">
                          {FREE_READING_MILESTONES.map((ms) => (
                            <div
                              key={ms.minutes}
                              className="px-1.5 py-1.5 rounded-lg border border-[#231915]/20 bg-[#f9f1de] text-center font-mono text-[11px] font-bold text-[#231915] tabular-nums dark:border-[#8FA396]/25 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                            >
                              <div>
                                {ms.minutes}
                                {saveData.profile.demoSpeedTimer ? 's' : 'm'}
                              </div>
                              <div className="text-[#187a4e] dark:text-[#62D39A]">
                                +{ms.rewardSteps}
                              </div>
                            </div>
                          ))}
                        </div>
                        <p className="text-[11px] text-[#554238] leading-snug dark:text-[#C9C0AE]">
                          Marcos não cumulativos. Sessões com menos de 10{' '}
                          {saveData.profile.demoSpeedTimer ? 'seg' : 'min'} não
                          são registradas no histórico nem pontuam no Bingo (sem
                          consumir sua cota diária).
                        </p>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Unified Roulette Modal (accessible from Journey trail, Desktop sidebar, and Right panel) */}
      {rouletteModalOpen && !readingModeLocked && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Roleta de Missões Rápidas"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setRouletteModalOpen(false);
            }
          }}
        >
          <div className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border-t-[3px] sm:border-[3px] border-[#231915] bg-[#fdf9ef] shadow-[0_-6px_24px_rgba(35,25,21,0.35)] pb-safe dark:border-[#64766B] dark:bg-[#1E2621]">
            <div className="sticky top-0 z-10 px-4 py-3 bg-[#fdf9ef] border-b-2 border-[#231915] flex items-center justify-between gap-2 dark:bg-[#1E2621] dark:border-[#64766B]">
              <div className="flex items-center gap-2 min-w-0">
                <RotateCw className="w-4 h-4 text-[#d63628] shrink-0 dark:text-[#FF8A7A]" />
                <h2 className="font-display text-base font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                  {activeMission ? 'Missão Sorteada' : 'Roleta de Missões'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setRouletteModalOpen(false)}
                aria-label="Fechar janela da roleta"
                className="min-w-[40px] min-h-[40px] rounded-xl border-2 border-[#231915] bg-[#ebdcb9] text-[#231915] flex items-center justify-center cursor-pointer dark:border-[#64766B] dark:bg-[#2B3630] dark:text-[#F5EFE1]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4">
              <RouletteWheel
                modal
                activeMission={activeMission}
                isMissionTimerFinished={isMissionTimerFinished}
                books={saveData.books}
                dailyCount={saveData.dailyProgress.rewardedQuickMissionsCount}
                dailyLimit={saveData.profile.dailyQuickMissionLimit}
                coinBalance={coinWallet.balance}
                onSpinResult={handleSpinRoulette}
                onPaidRerollRoulette={handlePaidRerollRoulette}
                onOpenCoinShop={() => {
                  setRouletteModalOpen(false);
                  setCoinShopOpen(true);
                }}
                onStartMission={handleStartMission}
                onAssignBook={handleAssignBookToMission}
                onOpenTimer={() => {
                  setRouletteModalOpen(false);
                  handleNavigate('timer');
                }}
                onNavigateToLibrary={() => {
                  setRouletteModalOpen(false);
                  handleNavigate('library');
                }}
                onSaveForLater={() => setRouletteModalOpen(false)}
                onDiscardMission={handleDiscardReadyMission}
              />
            </div>
          </div>
        </div>
      )}

      {/* Unified Full Chronicle Modal */}
      {chronicleModalOpen && !readingModeLocked && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unified-chronicle-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setChronicleModalOpen(false);
          }}
        >
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border-t-[3px] sm:border-[3px] border-[#231915] bg-[#fdf9ef] max-h-[85vh] flex flex-col overflow-hidden pb-safe dark:border-[#64766B] dark:bg-[#1E2621]">
            <div className="px-4 py-3 bg-[#231915] text-[#fdf9ef] flex items-center justify-between">
              <div className="flex items-center gap-2 font-display font-bold text-base">
                <ScrollText className="w-4 h-4 text-[#f8d35c]" />
                <h2 id="unified-chronicle-title">Crônica da Jornada</h2>
              </div>
              <button
                type="button"
                onClick={() => setChronicleModalOpen(false)}
                aria-label="Fechar Crônica"
                className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2.5">
              {saveData.adventureLog.length === 0 ? (
                <p className="text-sm text-[#554238] text-center py-6 dark:text-[#C9C0AE]">
                  Nenhum registro ainda. Gire a roleta ou cadastre um livro para começar!
                </p>
              ) : (
                saveData.adventureLog.map((entry) => {
                  const meta = getChronicleCategoryMeta(entry.kind);
                  const EntryIcon = meta.Icon;
                  return (
                    <div
                      key={entry.id}
                      className="p-3 rounded-xl border border-[#231915]/25 bg-[#f9f1de] flex items-start gap-3 dark:border-[#8FA396]/35 dark:bg-[#212A25]"
                    >
                      <div
                        className="w-8 h-8 rounded-lg border border-[#231915] flex items-center justify-center shrink-0 mt-0.5 dark:border-[#64766B]"
                        style={{ backgroundColor: meta.bg, color: meta.fg }}
                      >
                        <EntryIcon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs sm:text-sm font-bold text-[#231915] dark:text-[#F5EFE1]">
                            {entry.title}
                          </p>
                          {entry.stepsDelta > 0 && (
                            <span className="font-mono text-xs font-bold text-[#187a4e] shrink-0 tabular-nums dark:text-[#62D39A]">
                              +{entry.stepsDelta}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#554238] mt-0.5 dark:text-[#C9C0AE]">
                          {entry.details}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
                          <p className="text-[10px] font-semibold text-[#554238]/75">
                            {meta.label} ·{' '}
                            {new Date(entry.timestamp).toLocaleString('pt-BR')}
                          </p>
                          {entry.tileIndex && (
                            <button
                              type="button"
                              onClick={() =>
                                handleFocusJourneyTile(
                                  entry.tileIndex!,
                                  entry.lapNumber ?? null
                                )
                              }
                              className="text-[11px] font-bold text-[#1f56d6] hover:underline cursor-pointer dark:text-[#82B7FF]"
                            >
                              Ver Casa {entry.tileIndex} →
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Post-Mission Summary + Optional Page Update Modal */}
      {missionReceipt && (
        <MissionCompleteModal
          receipt={missionReceipt}
          streakSummary={readingStreakSummary}
          onSaveBookPage={handleSavePostMissionPage}
          onGoToBingo={() => {
            setMissionReceipt(null);
            handleNavigate('bingo');
          }}
          onGoToLibrary={() => {
            setMissionReceipt(null);
            handleNavigate('library');
          }}
          onGoToJourney={() => {
            setMissionReceipt(null);
            handleNavigate('board');
          }}
          onClose={() => {
            setMissionReceipt(null);
            if (currentScreen === 'timer' && !saveRef.current.activeMission) {
              skipNextScrollResetRef.current = true;
              setFocusTileRequest(null);
              setJourneyEntryNonce((prev) => prev + 1);
              setCurrentScreen('board');
            }
          }}
        />
      )}

      {/* Book Completion Celebration Modal */}
      {bookCelebration && (
        <BookCelebrationModal
          celebration={bookCelebration}
          playerName={saveData.profile.name || 'Explorador'}
          pawnId={shareCardPawnId}
          pawnImageSrc={shareCardPawnImageSrc}
          onGoToBoard={() => {
            setBookCelebration(null);
            handleNavigate('board');
          }}
          onGoToBingo={() => {
            setBookCelebration(null);
            handleNavigate('bingo');
          }}
          onGoToTrophies={() => {
            setBookCelebration(null);
            handleNavigate('trophies');
          }}
          onClose={() => setBookCelebration(null)}
        />
      )}
      {/* Cloud Local/Remote Import & Conflict Resolution Modal */}
      {cloudConflict && (
        <CloudConflictModal
          conflict={cloudConflict}
          busy={authBusy}
          errorMsg={cloudError}
          diagnostic={cloudDiagnostic}
          onImportOrMerge={handleResolveImportOrMerge}
          onUseCloudOnly={handleResolveUseCloudOnly}
          onConfirmForceReset={handleConfirmForceReset}
          onCancelSignOut={handleSignOutGoogle}
        />
      )}

      {/* Explicit Cloud Import Modal (Profile -> Salvamento na Nuvem -> Importar progresso existente) */}
      {cloudUser && cloudImportModal && (
        <CloudImportModal
          user={cloudUser}
          remoteSave={cloudImportModal.remoteSave}
          remoteRevision={cloudImportModal.remoteRevision}
          remoteMigratedFromLocal={cloudImportModal.remoteMigratedFromLocal}
          initialJsonPayload={cloudImportModal.initialJsonPayload}
          busy={cloudImportBusy}
          errorMsg={cloudImportError}
          diagnostic={cloudImportDiagnostic}
          onConfirmImport={handleConfirmCloudImport}
          onCancel={() => {
            if (cloudImportBusy) return;
            setCloudImportModal(null);
            setCloudImportError(null);
            setCloudImportDiagnostic(null);
          }}
        />
      )}

      {/* Full-Screen Editorial Habit & Trophy Celebration + Canvas Share Modal */}
      {replayCelebration ? (
        <HabitCelebrationModal
          event={replayCelebration}
          pawnId={shareCardPawnId}
          pawnImageSrc={shareCardPawnImageSrc}
          onContinue={() => setReplayCelebration(null)}
          onDismissAll={() => setReplayCelebration(null)}
        />
      ) : (
        celebrationQueue.length > 0 &&
        !missionReceipt &&
        !bookCelebration &&
        !cloudConflict &&
        !cloudImportModal && (
          <HabitCelebrationModal
            event={celebrationQueue[0]}
            pawnId={shareCardPawnId}
            pawnImageSrc={shareCardPawnImageSrc}
            queuePosition={1}
            queueTotal={celebrationQueue.length}
            onContinue={() => setCelebrationQueue((prev) => prev.slice(1))}
            onDismissAll={() => setCelebrationQueue([])}
          />
        )
      )}
      {/* Editorial Coins & Rewards Shop Modal (zero Firestore writes, Spark-safe) */}
      <CoinShopModal
        open={coinShopOpen && currentScreen !== 'shop'}
        onClose={() => setCoinShopOpen(false)}
        wallet={coinWallet}
        profile={saveData.profile}
        planTier={planEntitlement.tier}
        todayKey={readingStreakSummary.todayKey}
        currentStreak={readingStreakSummary.currentStreak}
        isReadingLocked={readingModeLocked}
        rescueEligibility={streakRescueEligibility}
        onBuyRouletteReroll={handleBuyRouletteRerollFromShop}
        onBuyStreakFreeze={handleBuyStreakFreeze}
        onBuyNextSessionBoost={handleBuyNextSessionBoost}
        onBuyStreakRescue24h={handleBuyStreakRescue24h}
        onBuyCosmetic={handleBuyCosmetic}
        onToggleEquipCosmetic={handleToggleEquipCosmetic}
        onResetPawnColor={handleResetPawnColor}
        onRequestPremium={handleOpenPremiumModal}
      />

      {/* Editorial Free/Premium Info & Manual Activation Modal (zero checkout/billing) */}
      <PremiumFeatureModal
        isOpen={premiumModalState.open}
        onClose={handleClosePremiumModal}
        entitlement={planEntitlement}
        cloudUser={cloudUser}
        highlightedFeature={premiumModalState.feature}
        contextLabel={premiumModalState.contextLabel}
      />
    </div>
    </MascotColorProvider>
  );
}
