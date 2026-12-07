import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  Crosshair,
  Crown,
  Edit3,
  ExternalLink,
  Flame,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Share2,
  Shield,
  Sparkles,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  CLUB_DEFAULT_INVITE_TTL_DAYS,
  CLUB_EMBLEM_OPTIONS,
  CLUB_MAX_MEMBERS,
  DEFAULT_CLUB_VISIBILITY,
  type AdventureClub,
  type ClubBookReactionSummary,
  type ClubBookReactionType,
  type ClubCommonBook,
  type ClubCommonBookInput,
  type ClubCommonBookSuggestion,
  type ClubCommonBookSuggestionInput,
  type ClubEmblemId,
  type ClubInvite,
  type ClubJoinRequest,
  type ClubMember,
  type ClubMemberProgress,
  type ClubMemberRankingSummary,
  type ClubNudge,
  type ClubProgressSyncStatus,
  type ClubRankingSyncStatus,
  type ClubSharedBook,
  type ClubSharedBooksSyncStatus,
  type ClubVisibility,
  type SharedProgressSnapshot,
  type UserClubMembership,
} from '@/src/types/club';
import {
  buildClubChallengeContributionMap,
  computeClubWeeklyChallenge,
  type ClubCommonBookProgressSummary,
} from '@/src/components/club/clubChallengeHelpers';
import type { Book, CloudAuthUser, PlayerProfile, ScreenId } from '@/src/types/game';
import {
  evaluateClubSlotEligibility,
  type PremiumFeatureKey,
  type UserPlanTier,
} from '@/src/types/plan';
import type { ReadingStreakSummary } from '@/src/engine/readingStreak';
import {
  BOARD_ROUTE_VERSION_CLASSIC,
  PAWNS,
  getTerritoryForTile,
} from '@/src/config/gameConfig';
import { PawnAvatar } from '@/src/components/IllustratedIcons';
import { getPlayerPawnColor } from '@/src/components/pawnVisuals';
import { ClubEmblemBadge } from '@/src/components/ClubEmblemBadge';
import { ClubRankingSection } from '@/src/components/club/ClubRankingSection';
import { ClubChallengeBlock } from '@/src/components/club/ClubChallengeBlock';
import { ClubNudgeBanner } from '@/src/components/club/ClubNudgeBanner';
import { ClubMemberShelfModal } from '@/src/components/club/ClubMemberShelfModal';
import {
  computeClubWeeklyPulse,
  formatPulseMinutes,
} from '@/src/components/club/clubPulseHelpers';
import { getIsoWeekKeyFromDateKey } from '@/src/firebase/clubRankingHelpers';
import {
  isClubChallengeMetaSharedBookDoc,
  summarizeClubBookReactionsByBookId,
} from '@/src/firebase/clubSharedBooksHelpers';
import { ReadingStatisticsSection } from '@/src/components/reading/ReadingStreakWidgets';
import { buildClubJourneyRoster } from '@/src/firebase/clubProgressHelpers';
import {
  buildClubInviteShareText,
  buildClubInviteUrl,
  buildWhatsAppInviteUrl,
  extractInviteTokenFromInput,
  sanitizeClubDescription,
  sanitizeClubName,
} from '@/src/firebase/clubInviteStorage';
import {
  approveJoinRequest,
  cancelJoinRequest,
  createAdventureClub,
  createClubInvite,
  dissolveClub,
  fetchClubInvitePreview,
  formatClubErrorForUser,
  joinPublicClub,
  leaveClubVoluntarily,
  listPublicClubs,
  rejectJoinRequest,
  removeClubMember,
  requestJoinClub,
  revokeClubInvite,
  subscribeToClubJoinRequests,
  subscribeToFounderInvites,
  subscribeToOwnJoinRequest,
  transferClubFounder,
  updateClubMetadata,
  updateOwnMemberProfile,
  type InvitePreviewResult,
} from '@/src/firebase/clubService';

interface ClubViewProps {
  cloudUser: CloudAuthUser | null;
  profile: PlayerProfile;
  authBusy: boolean;
  showRedirectFallback: boolean;
  pendingInviteToken: string | null;
  /** Lifted real-time club state managed centrally by App.tsx (zero duplicate listeners) */
  membership: UserClubMembership | null;
  membershipLoading: boolean;
  club: AdventureClub | null;
  clubLoading: boolean;
  /** Active clubs list (populated strictly for the authorized multi-club creator) */
  userActiveClubs: AdventureClub[];
  switchingClubBusy: boolean;
  onSwitchActiveClub: (targetClubId: string) => Promise<void>;
  members: ClubMember[];
  progressByUid: Record<string, ClubMemberProgress>;
  clubSyncStatus: ClubProgressSyncStatus;
  ownSnapshot: SharedProgressSnapshot;
  rankingsByUid: Record<string, ClubMemberRankingSummary>;
  clubRankingSyncStatus: ClubRankingSyncStatus;
  rankingTodayKey: string;
  rankingNowMs: number;
  streakSummary?: ReadingStreakSummary;
  sharedBooks: ClubSharedBook[];
  clubSharedBooksSyncStatus: ClubSharedBooksSyncStatus;
  ownSharedBooksCount: number;
  clubStreamError: string | null;
  onLocateExplorerOnBoard: (tileIndex: number, lapNumber?: number | null) => void;
  onClearPendingInvite: () => void;
  onSignInGoogle: () => void;
  onSignInGoogleRedirect: () => void;
  onNavigate: (screen: ScreenId) => void;
  challengesAlertCount?: number;
  collectionAlertCount?: number;
  incomingNudges?: ClubNudge[];
  sentNudgedUidsToday?: Record<string, string>;
  sendingNudgeUid?: string | null;
  onSendClubNudge?: (targetUid: string, targetNickname: string) => Promise<void>;
  onDismissClubNudges?: () => void;
  onReadFromClubNudge?: () => void;
  weeklyChallengeBonusClaimed?: boolean;
  onClaimWeeklyChallengeBonus?: () => void;
  commonBook?: ClubCommonBook | null;
  commonBookProgress?: ClubCommonBookProgressSummary | null;
  commonBookSuggestions?: ClubCommonBookSuggestion[];
  commonBookBonusClaimed?: boolean;
  commonBookBusy?: boolean;
  onClaimCommonBookBonus?: () => void;
  onSaveCommonBook?: (
    input: ClubCommonBookInput,
    options?: { preserveCycleId?: string | null; promoteSuggestionDocId?: string | null }
  ) => Promise<boolean>;
  onClearCommonBook?: () => Promise<boolean>;
  onAddCommonBookSuggestion?: (input: ClubCommonBookSuggestionInput) => Promise<boolean>;
  onDeleteCommonBookSuggestion?: (suggestion: ClubCommonBookSuggestion) => Promise<boolean>;
  onAddCommonBookToShelf?: (commonBook: ClubCommonBook) => void;
  /** Optional local shelf books for quick prefill in club common book / suggestion forms (strictly local, never auto-shared) */
  ownBooks?: Book[];
  bookReactionsByBookId?: Record<string, ClubBookReactionSummary>;
  reactingBookKey?: string | null;
  onToggleBookReaction?: (
    book: ClubSharedBook,
    reactionType: ClubBookReactionType
  ) => Promise<void>;
  sectionRequest?: ClubSectionRequest | null;
  planTier?: UserPlanTier;
  onRequestPremium?: (feature: PremiumFeatureKey, contextLabel?: string) => void;
  onToast: (msg: string) => void;
}

export type ClubSectionId =
  | 'overview'
  | 'ranking'
  | 'rhythm'
  | 'invites'
  | 'manage';

export interface ClubSectionRequest {
  section: ClubSectionId;
  nonce: number;
}

function formatDatePtBr(iso: string): string {
  if (!iso) return 'Agora';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Agora';
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTimePtBr(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ClubView: React.FC<ClubViewProps> = ({
  cloudUser,
  profile,
  authBusy,
  showRedirectFallback,
  pendingInviteToken,
  membership,
  membershipLoading,
  club,
  clubLoading,
  userActiveClubs,
  switchingClubBusy,
  onSwitchActiveClub,
  members,
  progressByUid,
  clubSyncStatus,
  ownSnapshot,
  rankingsByUid,
  clubRankingSyncStatus,
  rankingTodayKey,
  rankingNowMs,
  streakSummary,
  sharedBooks,
  clubSharedBooksSyncStatus,
  ownSharedBooksCount,
  clubStreamError,
  onLocateExplorerOnBoard,
  onClearPendingInvite,
  onSignInGoogle,
  onSignInGoogleRedirect,
  onNavigate,
  challengesAlertCount: _challengesAlertCount = 0,
  collectionAlertCount: _collectionAlertCount = 0,
  incomingNudges = [],
  sentNudgedUidsToday = {},
  sendingNudgeUid = null,
  onSendClubNudge,
  onDismissClubNudges,
  onReadFromClubNudge,
  weeklyChallengeBonusClaimed = false,
  onClaimWeeklyChallengeBonus,
  commonBook = null,
  commonBookProgress = null,
  commonBookSuggestions = [],
  commonBookBonusClaimed = false,
  commonBookBusy = false,
  onClaimCommonBookBonus,
  onSaveCommonBook,
  onClearCommonBook,
  onAddCommonBookSuggestion,
  onDeleteCommonBookSuggestion,
  onAddCommonBookToShelf,
  ownBooks = [],
  bookReactionsByBookId,
  reactingBookKey = null,
  onToggleBookReaction,
  sectionRequest = null,
  planTier = 'free',
  onRequestPremium,
  onToast,
}) => {
  // ClubView-only secondary streams (founder pending requests/invites & requester's own pending request)
  const [pendingRequests, setPendingRequests] = useState<ClubJoinRequest[]>([]);
  const [ownJoinRequest, setOwnJoinRequest] = useState<ClubJoinRequest | null>(
    null
  );
  const [founderInvites, setFounderInvites] = useState<ClubInvite[]>([]);
  const [clubError, setClubError] = useState<string | null>(null);

  // No-club mode UI (also reused inside multi-club creator "+ Novo / Entrar" modal)
  const [entryMode, setEntryMode] = useState<
    'overview' | 'discover' | 'create' | 'join'
  >(pendingInviteToken ? 'join' : 'overview');
  const [createName, setCreateName] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createEmblem, setCreateEmblem] = useState<ClubEmblemId>('owl_crest');
  const [createVisibility, setCreateVisibility] = useState<ClubVisibility>(
    DEFAULT_CLUB_VISIBILITY
  );

  // Open public club discovery UI
  const [publicSearchInput, setPublicSearchInput] = useState('');
  const [publicClubs, setPublicClubs] = useState<AdventureClub[]>([]);
  const [publicClubsLoading, setPublicClubsLoading] = useState(false);
  const [publicClubsLoaded, setPublicClubsLoaded] = useState(false);

  // Multi-club creator modal to create/join another club without leaving current clubs
  const [creatorAddModalMode, setCreatorAddModalMode] = useState<
    null | 'create' | 'discover' | 'join'
  >(null);

  // Join-via-invite UI
  const [inviteInput, setInviteInput] = useState(pendingInviteToken ?? '');
  const [invitePreview, setInvitePreview] =
    useState<InvitePreviewResult | null>(null);
  const [invitePreviewBusy, setInvitePreviewBusy] = useState(false);

  // Active club tabs & modals — default primary entry prioritizes Livro em Comum & Ranking
  const [activeClubSection, setActiveClubSection] = useState<ClubSectionId>(
    () =>
      sectionRequest?.section === 'ranking'
        ? 'overview'
        : sectionRequest?.section ?? 'overview'
  );
  const [selectedMemberShelfUid, setSelectedMemberShelfUid] = useState<
    string | null
  >(null);

  useEffect(() => {
    if (!sectionRequest) return;
    setActiveClubSection(
      sectionRequest.section === 'ranking' ? 'overview' : sectionRequest.section
    );
  }, [sectionRequest]);

  useEffect(() => {
    setSelectedMemberShelfUid(null);
    if (!sectionRequest) {
      setActiveClubSection('overview');
    }
  }, [club?.id]);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [inviteTtlDays, setInviteTtlDays] = useState<number>(
    CLUB_DEFAULT_INVITE_TTL_DAYS
  );
  const [showExpiredInvites, setShowExpiredInvites] = useState(false);
  const [clubSwitcherExpanded, setClubSwitcherExpanded] = useState(false);
  const [privacyNoticeExpanded, setPrivacyNoticeExpanded] = useState(false);

  // Founder edit modal
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editEmblem, setEditEmblem] = useState<ClubEmblemId>('owl_crest');
  const [editVisibility, setEditVisibility] = useState<ClubVisibility>(
    DEFAULT_CLUB_VISIBILITY
  );

  // Safe confirmation states
  const [confirmRemoveMember, setConfirmRemoveMember] =
    useState<ClubMember | null>(null);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [transferTargetUid, setTransferTargetUid] = useState<string>('');
  const [confirmTransferOpen, setConfirmTransferOpen] = useState(false);
  const [confirmDissolveOpen, setConfirmDissolveOpen] = useState(false);
  const [dissolveConfirmText, setDissolveConfirmText] = useState('');

  // Track last rejected notification cleanly
  const [rejectedClubNotice, setRejectedClubNotice] = useState<string | null>(
    null
  );

  const clubSlotEligibility = useMemo(
    () =>
      evaluateClubSlotEligibility({
        uid: cloudUser?.uid,
        planTier,
        activeClubs: userActiveClubs,
        fallbackActiveClubId:
          membership?.status === 'active' ? membership.activeClubId : null,
        fallbackRole: membership?.role ?? null,
      }),
    [
      cloudUser?.uid,
      planTier,
      userActiveClubs,
      membership?.status,
      membership?.activeClubId,
      membership?.role,
    ]
  );

  const canManageMultipleClubs = clubSlotEligibility.canManageMultipleClubs;

  // Sync incoming deep-link invite token into form
  useEffect(() => {
    if (pendingInviteToken) {
      setInviteInput(pendingInviteToken);
      setEntryMode('join');
      if (canManageMultipleClubs && membership?.status === 'active') {
        setCreatorAddModalMode('join');
      }
    }
  }, [pendingInviteToken, canManageMultipleClubs, membership?.status]);

  // Clear local error state when signing out
  useEffect(() => {
    if (!cloudUser) {
      setPendingRequests([]);
      setOwnJoinRequest(null);
      setFounderInvites([]);
      setClubError(null);
      setPublicClubs([]);
      setPublicClubsLoaded(false);
      setCreatorAddModalMode(null);
    }
  }, [cloudUser]);

  const activeClubId =
    membership?.status === 'active' ? membership.activeClubId : null;
  const pendingClubId = membership?.pendingClubId ?? null;
  const isFounder = Boolean(
    cloudUser && club && club.founderUid === cloudUser.uid
  );

  // 1. Subscribe to join requests & invites ONLY when authenticated user is the active founder
  useEffect(() => {
    if (!cloudUser || !activeClubId || !isFounder) {
      setPendingRequests([]);
      setFounderInvites([]);
      return;
    }

    const unsubReqs = subscribeToClubJoinRequests(
      activeClubId,
      (reqs) => {
        setPendingRequests(reqs);
      },
      (err) => {
        setClubError(formatClubErrorForUser(err));
      }
    );

    const unsubInvites = subscribeToFounderInvites(
      activeClubId,
      cloudUser.uid,
      (invs) => {
        setFounderInvites(invs);
      },
      (err) => {
        setClubError(formatClubErrorForUser(err));
      }
    );

    return () => {
      unsubReqs();
      unsubInvites();
    };
  }, [cloudUser, activeClubId, isFounder]);

  // 4. Subscribe to requester's own join request status ONLY while waiting for approval
  useEffect(() => {
    if (!cloudUser || !pendingClubId) {
      setOwnJoinRequest(null);
      return;
    }

    const pendingNameSnapshot = membership?.pendingClubName ?? 'o clube';
    const unsubOwnReq = subscribeToOwnJoinRequest(
      pendingClubId,
      cloudUser.uid,
      (req) => {
        setOwnJoinRequest(req);
        if (req?.status === 'rejected') {
          setRejectedClubNotice(pendingNameSnapshot);
        }
      },
      () => {
        // Ignore transient permission errors if request was cleared
      }
    );

    return () => {
      unsubOwnReq();
    };
  }, [cloudUser, pendingClubId, membership?.pendingClubName]);

  // Auto-load invite preview when signed in with an incoming invite link
  const handleLookupInvite = useCallback(async (rawInput: string) => {
    const token = extractInviteTokenFromInput(rawInput);
    if (!token) {
      setInvitePreview({ status: 'not_found' });
      return;
    }
    setInvitePreviewBusy(true);
    setClubError(null);
    try {
      const preview = await fetchClubInvitePreview(token);
      setInvitePreview(preview);
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setInvitePreviewBusy(false);
    }
  }, []);

  useEffect(() => {
    if (
      cloudUser &&
      pendingInviteToken &&
      (membership?.status !== 'active' || canManageMultipleClubs)
    ) {
      void handleLookupInvite(pendingInviteToken);
    }
  }, [
    cloudUser,
    pendingInviteToken,
    membership?.status,
    canManageMultipleClubs,
    handleLookupInvite,
  ]);

  const handleLoadPublicClubs = useCallback(async (searchTerm?: string) => {
    setPublicClubsLoading(true);
    setClubError(null);
    try {
      const found = await listPublicClubs(searchTerm);
      setPublicClubs(found);
      setPublicClubsLoaded(true);
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setPublicClubsLoading(false);
    }
  }, []);

  // Load open public clubs automatically the first time user opens discovery
  useEffect(() => {
    if (!cloudUser) return;
    const isDiscoverOpen =
      (!activeClubId && entryMode === 'discover') ||
      creatorAddModalMode === 'discover';
    if (isDiscoverOpen && !publicClubsLoaded && !publicClubsLoading) {
      void handleLoadPublicClubs(publicSearchInput);
    }
  }, [
    cloudUser,
    activeClubId,
    entryMode,
    creatorAddModalMode,
    publicClubsLoaded,
    publicClubsLoading,
    publicSearchInput,
    handleLoadPublicClubs,
  ]);

  const ownMemberRecord = useMemo(
    () => members.find((m) => m.uid === cloudUser?.uid) ?? null,
    [members, cloudUser?.uid]
  );

  const journeyRoster = useMemo(
    () =>
      buildClubJourneyRoster({
        currentUserUid: cloudUser?.uid,
        ownSnapshot,
        members,
        progressByUid,
      }),
    [cloudUser?.uid, ownSnapshot, members, progressByUid]
  );

  const journeyRosterByUid = useMemo(() => {
    const map = new Map<string, (typeof journeyRoster)[number]>();
    for (const explorer of journeyRoster) {
      map.set(explorer.uid, explorer);
    }
    return map;
  }, [journeyRoster]);

  const currentRankingWeekKey = useMemo(
    () => getIsoWeekKeyFromDateKey(rankingTodayKey),
    [rankingTodayKey]
  );

  const weeklyPulse = useMemo(
    () =>
      computeClubWeeklyPulse({
        currentUserUid: cloudUser?.uid ?? '',
        members,
        rankingsByUid,
        sharedBooks,
        todayKey: rankingTodayKey,
        nowMs: rankingNowMs,
        ownStreakSummary: streakSummary,
      }),
    [
      cloudUser?.uid,
      members,
      rankingsByUid,
      sharedBooks,
      rankingTodayKey,
      rankingNowMs,
      streakSummary,
    ]
  );

  const otherMembers = useMemo(
    () => members.filter((m) => m.uid !== cloudUser?.uid),
    [members, cloudUser?.uid]
  );

  const activeMemberUids = useMemo(
    () => members.filter((m) => m.status === 'active').map((m) => m.uid),
    [members]
  );

  const sharedBookCountByUid = useMemo(() => {
    const activeUids = new Set(activeMemberUids);
    const counts: Record<string, number> = {};
    for (const book of sharedBooks) {
      if (isClubChallengeMetaSharedBookDoc(book)) continue;
      if (!activeUids.has(book.ownerUid)) continue;
      counts[book.ownerUid] = (counts[book.ownerUid] ?? 0) + 1;
    }
    return counts;
  }, [activeMemberUids, sharedBooks]);

  const resolvedBookReactionsByBookId = useMemo(
    () =>
      bookReactionsByBookId ??
      summarizeClubBookReactionsByBookId({
        sharedBooks,
        activeMemberUids,
        currentUserUid: cloudUser?.uid,
      }),
    [bookReactionsByBookId, sharedBooks, activeMemberUids, cloudUser?.uid]
  );

  const [commonBookActionRequest, setCommonBookActionRequest] = useState<{
    type: 'define' | 'suggest';
    nonce: number;
  } | null>(null);
  const commonBookBlockRef = React.useRef<HTMLDivElement | null>(null);

  const handleRequestCommonBookAction = (type: 'define' | 'suggest') => {
    setCommonBookActionRequest((prev) => ({
      type,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
    commonBookBlockRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
  };

  const weeklyChallengeSummary = useMemo(
    () =>
      computeClubWeeklyChallenge({
        currentUserUid: cloudUser?.uid ?? '',
        members,
        rankingsByUid,
        todayKey: rankingTodayKey,
        nowMs: rankingNowMs,
        commonBookProgress,
      }),
    [
      cloudUser?.uid,
      members,
      rankingsByUid,
      rankingTodayKey,
      rankingNowMs,
      commonBookProgress,
    ]
  );

  const memberContributionByUid = useMemo(
    () =>
      buildClubChallengeContributionMap({
        currentUserUid: cloudUser?.uid ?? '',
        members,
        weeklyChallenge: weeklyChallengeSummary,
        commonBookProgress,
      }),
    [cloudUser?.uid, members, weeklyChallengeSummary, commonBookProgress]
  );

  const selectedMemberShelf = useMemo(
    () =>
      selectedMemberShelfUid
        ? members.find((m) => m.uid === selectedMemberShelfUid) ?? null
        : null,
    [members, selectedMemberShelfUid]
  );

  const activeInvites = useMemo(() => {
    const now = Date.now();
    return founderInvites.filter(
      (inv) => inv.status === 'active' && inv.expiresAtMs > now
    );
  }, [founderInvites]);

  const inactiveInvites = useMemo(() => {
    const now = Date.now();
    return founderInvites.filter(
      (inv) => inv.status === 'revoked' || inv.expiresAtMs <= now
    );
  }, [founderInvites]);

  const profileDiffersFromClub = Boolean(
    ownMemberRecord &&
      (ownMemberRecord.nickname !== profile.name.trim().slice(0, 40) ||
        ownMemberRecord.pawnId !== profile.pawnId)
  );

  const displayClubError = clubError || clubStreamError;

  // Handlers
  const handleCreateClub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloudUser) return;
    if (!clubSlotEligibility.canCreateOwnClub) {
      if (clubSlotEligibility.createBlockedReason === 'already-in-club-free') {
        onRequestPremium?.('dual_clubs');
        return;
      }
      setClubError(
        clubSlotEligibility.createBlockedReason === 'own-club-slot-full'
          ? 'No plano Premium você já ocupa sua vaga de 1 clube próprio. Você ainda pode participar de 1 clube externo.'
          : `Você atingiu o limite máximo de ${clubSlotEligibility.maxTotalClubs} clubes ativos.`
      );
      return;
    }
    setClubError(null);
    setActionBusy('create');
    try {
      await createAdventureClub({
        uid: cloudUser.uid,
        name: createName,
        description: createDescription,
        emblemId: createEmblem,
        visibility: createVisibility,
        nickname: profile.name,
        pawnId: profile.pawnId,
        planTier,
      });
      setCreateName('');
      setCreateDescription('');
      setCreateVisibility(DEFAULT_CLUB_VISIBILITY);
      setCreatorAddModalMode(null);
      onClearPendingInvite();
      setActiveClubSection('overview');
      onToast('Clube de Aventura criado com sucesso!');
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setActionBusy(null);
    }
  };

  const handleJoinPublicClub = async (targetClub: AdventureClub) => {
    if (!cloudUser) return;
    if (!clubSlotEligibility.canJoinExternalClub) {
      if (clubSlotEligibility.joinBlockedReason === 'already-in-club-free') {
        onRequestPremium?.('dual_clubs');
        return;
      }
      setClubError(
        clubSlotEligibility.joinBlockedReason === 'external-club-slot-full'
          ? 'No plano Premium você já ocupa sua vaga de 1 clube externo. Você ainda pode criar 1 clube próprio.'
          : `Você atingiu o limite máximo de ${clubSlotEligibility.maxTotalClubs} clubes ativos.`
      );
      return;
    }
    setClubError(null);
    setActionBusy(`join_public:${targetClub.id}`);
    try {
      const res = await joinPublicClub({
        clubId: targetClub.id,
        uid: cloudUser.uid,
        nickname: profile.name,
        pawnId: profile.pawnId,
        shareBoardPosition: true,
        shareClubRankings: true,
        planTier,
      });
      setCreatorAddModalMode(null);
      setActiveClubSection('overview');
      onToast(`Você entrou no clube "${res.clubName}"!`);
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setActionBusy(null);
    }
  };

  const handleSubmitJoinRequest = async () => {
    if (!cloudUser || !invitePreview || invitePreview.status !== 'valid') {
      return;
    }
    if (!clubSlotEligibility.canJoinExternalClub) {
      if (clubSlotEligibility.joinBlockedReason === 'already-in-club-free') {
        onRequestPremium?.('dual_clubs');
        return;
      }
      setClubError(
        clubSlotEligibility.joinBlockedReason === 'external-club-slot-full'
          ? 'No plano Premium você já ocupa sua vaga de 1 clube externo. Você ainda pode criar 1 clube próprio.'
          : `Você atingiu o limite máximo de ${clubSlotEligibility.maxTotalClubs} clubes ativos.`
      );
      return;
    }
    setClubError(null);
    setRejectedClubNotice(null);
    setActionBusy('request_join');
    try {
      const res = await requestJoinClub({
        inviteToken: invitePreview.invite.token,
        uid: cloudUser.uid,
        nickname: profile.name,
        pawnId: profile.pawnId,
        planTier,
      });
      onClearPendingInvite();
      setInvitePreview(null);
      setInviteInput('');
      setCreatorAddModalMode(null);
      onToast(`Solicitação enviada para "${res.clubName}"!`);
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setActionBusy(null);
    }
  };

  const handleCancelPendingRequest = async () => {
    if (!cloudUser || !pendingClubId) return;
    setClubError(null);
    setActionBusy('cancel_request');
    try {
      await cancelJoinRequest({ clubId: pendingClubId, uid: cloudUser.uid });
      onToast('Solicitação cancelada.');
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setActionBusy(null);
    }
  };

  const handleGenerateInvite = async () => {
    if (!cloudUser || !club) return;
    setClubError(null);
    setActionBusy('generate_invite');
    try {
      await createClubInvite({
        clubId: club.id,
        founderUid: cloudUser.uid,
        founderNickname: ownMemberRecord?.nickname || profile.name,
        clubName: club.name,
        clubEmblemId: club.emblemId,
        ttlDays: inviteTtlDays,
      });
      setActiveClubSection('invites');
      onToast('Novo link de convite gerado!');
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setActionBusy(null);
    }
  };

  const handleRevokeInvite = async (token: string) => {
    setClubError(null);
    setActionBusy(`revoke:${token}`);
    try {
      await revokeClubInvite(token);
      onToast('Convite revogado. O link não pode mais ser usado.');
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setActionBusy(null);
    }
  };

  const handleCopyInviteLink = async (token: string) => {
    const url = buildClubInviteUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      onToast('Link de convite copiado!');
      window.setTimeout(() => {
        setCopiedToken((cur) => (cur === token ? null : cur));
      }, 2500);
    } catch {
      onToast('Copie o link selecionado no campo do convite.');
    }
  };

  const handleNativeShareInvite = async (invite: ClubInvite) => {
    const url = buildClubInviteUrl(invite.token);
    const text = buildClubInviteShareText(invite.clubName, url);
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Convite · ${invite.clubName}`,
          text,
          url,
        });
        return;
      } catch {
        // User cancelled share sheet or unsupported in embedded iframe -> fallback to clipboard
      }
    }
    await handleCopyInviteLink(invite.token);
  };

  const handleApproveRequest = async (req: ClubJoinRequest) => {
    if (!cloudUser || !club) return;
    setClubError(null);
    setActionBusy(`approve:${req.uid}`);
    try {
      await approveJoinRequest({
        clubId: club.id,
        founderUid: cloudUser.uid,
        requesterUid: req.uid,
      });
      onToast(`${req.nickname} agora faz parte do clube!`);
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setActionBusy(null);
    }
  };

  const handleRejectRequest = async (req: ClubJoinRequest) => {
    if (!cloudUser || !club) return;
    setClubError(null);
    setActionBusy(`reject:${req.uid}`);
    try {
      await rejectJoinRequest({
        clubId: club.id,
        founderUid: cloudUser.uid,
        requesterUid: req.uid,
      });
      onToast(`Solicitação de ${req.nickname} recusada.`);
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setActionBusy(null);
    }
  };

  const handleConfirmRemove = async () => {
    if (!cloudUser || !club || !confirmRemoveMember) return;
    setClubError(null);
    setActionBusy(`remove:${confirmRemoveMember.uid}`);
    try {
      await removeClubMember({
        clubId: club.id,
        founderUid: cloudUser.uid,
        targetUid: confirmRemoveMember.uid,
      });
      onToast(`${confirmRemoveMember.nickname} foi removido do clube.`);
      setConfirmRemoveMember(null);
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setActionBusy(null);
    }
  };

  const handleConfirmLeave = async () => {
    if (!cloudUser || !club) return;
    setClubError(null);
    setActionBusy('leave');
    try {
      await leaveClubVoluntarily({ clubId: club.id, uid: cloudUser.uid });
      setConfirmLeaveOpen(false);
      onToast('Você saiu do clube. Seu progresso pessoal segue intacto.');
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setActionBusy(null);
    }
  };

  const handleSaveClubEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloudUser || !club) return;
    setClubError(null);
    setActionBusy('edit_club');
    try {
      await updateClubMetadata({
        clubId: club.id,
        founderUid: cloudUser.uid,
        name: editName,
        description: editDescription,
        emblemId: editEmblem,
        visibility: editVisibility,
      });
      setEditModalOpen(false);
      onToast('Dados do clube atualizados!');
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setActionBusy(null);
    }
  };

  const handleSyncOwnClubProfile = async () => {
    if (!cloudUser || !club) return;
    setClubError(null);
    setActionBusy('sync_profile');
    try {
      await updateOwnMemberProfile({
        clubId: club.id,
        uid: cloudUser.uid,
        nickname: profile.name,
        pawnId: profile.pawnId,
      });
      onToast('Apelido e personagem atualizados no clube!');
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setActionBusy(null);
    }
  };

  const handleConfirmTransferFounder = async () => {
    if (!cloudUser || !club || !transferTargetUid) return;
    setClubError(null);
    setActionBusy('transfer_founder');
    try {
      const targetName =
        otherMembers.find((m) => m.uid === transferTargetUid)?.nickname ??
        'o participante';
      await transferClubFounder({
        clubId: club.id,
        currentFounderUid: cloudUser.uid,
        newFounderUid: transferTargetUid,
      });
      setConfirmTransferOpen(false);
      setTransferTargetUid('');
      setActiveClubSection('overview');
      onToast(`Liderança transferida para ${targetName}!`);
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setActionBusy(null);
    }
  };

  const handleConfirmDissolveClub = async () => {
    if (!cloudUser || !club) return;
    setClubError(null);
    setActionBusy('dissolve');
    try {
      await dissolveClub({ clubId: club.id, founderUid: cloudUser.uid });
      setConfirmDissolveOpen(false);
      setDissolveConfirmText('');
      onToast('Clube encerrado. Todos os participantes foram liberados.');
    } catch (err) {
      setClubError(formatClubErrorForUser(err));
    } finally {
      setActionBusy(null);
    }
  };

  const openEditClubModal = () => {
    if (!club) return;
    setEditName(club.name);
    setEditDescription(club.description);
    setEditEmblem(club.emblemId);
    setEditVisibility(club.visibility);
    setEditModalOpen(true);
  };

  const renderCreateClubForm = () => (
    <form
      onSubmit={(e) => void handleCreateClub(e)}
      className="p-5 space-y-4"
    >
      <div>
        <label
          htmlFor="club-name-input"
          className="block text-xs font-bold text-[#231915] mb-1 dark:text-[#F5EFE1]"
        >
          Nome do Clube *
        </label>
        <input
          id="club-name-input"
          type="text"
          required
          minLength={2}
          maxLength={50}
          value={createName}
          onChange={(e) => setCreateName(e.target.value)}
          placeholder="Ex.: Leitores da Torre Dourada"
          className="w-full min-h-[44px] px-3 py-2 rounded-xl border-2 border-[#231915]/30 bg-white text-sm text-[#231915] dark:border-[#8FA396]/35 dark:bg-[#232C27] dark:text-[#F5EFE1]"
        />
        <p className="text-[11px] text-[#554238] mt-1 dark:text-[#C9C0AE]">
          {sanitizeClubName(createName).length}/50 caracteres
        </p>
      </div>

      <div>
        <label
          htmlFor="club-desc-input"
          className="block text-xs font-bold text-[#231915] mb-1 dark:text-[#F5EFE1]"
        >
          Descrição curta (opcional)
        </label>
        <textarea
          id="club-desc-input"
          rows={2}
          maxLength={200}
          value={createDescription}
          onChange={(e) => setCreateDescription(e.target.value)}
          placeholder="Ex.: Amigos lendo fantasia, mistério e clássicos juntos."
          className="w-full px-3 py-2 rounded-xl border-2 border-[#231915]/30 bg-white text-sm text-[#231915] dark:border-[#8FA396]/35 dark:bg-[#232C27] dark:text-[#F5EFE1]"
        />
        <p className="text-[11px] text-[#554238] mt-1 dark:text-[#C9C0AE]">
          {sanitizeClubDescription(createDescription).length}/200 caracteres
        </p>
      </div>

      <div>
        <p className="text-xs font-bold text-[#231915] mb-2 dark:text-[#F5EFE1]">
          Visibilidade do clube
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setCreateVisibility('public')}
            className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-start gap-2.5 ${
              createVisibility === 'public'
                ? 'border-[#187a4e] bg-[#ecfdf5] shadow-[0_2px_0_#187a4e] dark:border-[#62D39A] dark:bg-[#163326]'
                : 'border-[#231915]/20 bg-[#fdf9ef] hover:border-[#231915]/50 dark:border-[#8FA396]/25 dark:bg-[#1E2621]'
            }`}
          >
            <Globe className="w-4 h-4 text-[#187a4e] shrink-0 mt-0.5 dark:text-[#62D39A]" />
            <span className="min-w-0">
              <strong className="block text-xs text-[#231915] dark:text-[#F5EFE1]">
                Visível na busca para todos
              </strong>
              <span className="block text-[11px] text-[#554238] mt-0.5 leading-snug dark:text-[#C9C0AE]">
                Aparece na busca de clubes abertos e leitores podem entrar
                direto (até {CLUB_MAX_MEMBERS} vagas).
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setCreateVisibility('invite_only')}
            className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-start gap-2.5 ${
              createVisibility === 'invite_only'
                ? 'border-[#1f56d6] bg-[#eff6ff] shadow-[0_2px_0_#1f56d6]'
                : 'border-[#231915]/20 bg-[#fdf9ef] hover:border-[#231915]/50 dark:border-[#8FA396]/25 dark:bg-[#1E2621]'
            }`}
          >
            <Lock className="w-4 h-4 text-[#1f56d6] shrink-0 mt-0.5 dark:text-[#82B7FF]" />
            <span className="min-w-0">
              <strong className="block text-xs text-[#231915] dark:text-[#F5EFE1]">
                Apenas por convite
              </strong>
              <span className="block text-[11px] text-[#554238] mt-0.5 leading-snug dark:text-[#C9C0AE]">
                Oculto da busca pública. Entrada somente com link de convite e
                aprovação do fundador.
              </span>
            </span>
          </button>
        </div>
      </div>

      <div>
        <p className="text-xs font-bold text-[#231915] mb-2 dark:text-[#F5EFE1]">
          Escolha o emblema do clube
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {CLUB_EMBLEM_OPTIONS.map((opt) => {
            const selected = createEmblem === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCreateEmblem(opt.id)}
                className={`p-2.5 rounded-xl border-2 flex flex-col items-center gap-1.5 text-center transition-all cursor-pointer ${
                  selected
                    ? 'border-[#d63628] bg-[#f8d35c]/35 shadow-[0_2px_0_#231915] dark:border-[#FF8A7A] dark:shadow-[0_2px_0_#080B09]'
                    : 'border-[#231915]/20 bg-[#fdf9ef] hover:border-[#231915]/50 dark:border-[#8FA396]/25 dark:bg-[#1E2621]'
                }`}
              >
                <ClubEmblemBadge emblemId={opt.id} size="sm" />
                <span className="text-[11px] font-bold text-[#231915] leading-tight dark:text-[#F5EFE1]">
                  {opt.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-3 rounded-xl border border-[#231915]/20 bg-[#f9f1de] flex items-center gap-3 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
        <PawnAvatar pawnId={profile.pawnId} size="sm" isCurrentUser={true} />
        <div className="min-w-0 text-xs">
          <p className="font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
            Você entrará como Fundador: {profile.name}
          </p>
          <p className="text-[11px] text-[#554238] dark:text-[#C9C0AE]">
            Limite de {CLUB_MAX_MEMBERS} participantes ·{' '}
            {createVisibility === 'public'
              ? 'Clube público (aberto na busca).'
              : 'Clube privado (convites sob sua aprovação).'}
          </p>
        </div>
      </div>

      <p className="px-3 py-2.5 rounded-xl border border-[#231915]/15 bg-[#fdf9ef] text-[11px] font-medium text-[#554238] leading-relaxed dark:border-[#8FA396]/25 dark:bg-[#1E2621] dark:text-[#C9C0AE]">
        Ao entrar no clube, sua posição na trilha e seus resumos nos rankings e
        desafios aparecem automaticamente para o grupo. Seus livros continuam
        privados até você compartilhá-los individualmente na Estante.
      </p>

      <button
        type="submit"
        disabled={
          actionBusy !== null || sanitizeClubName(createName).length < 2
        }
        className="w-full min-h-[48px] board-button bg-[#187a4e] text-[#fdf9ef] px-4 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
      >
        {actionBusy === 'create' ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Sparkles className="w-4 h-4" />
        )}
        <span>Fundar Clube de Aventura</span>
      </button>
    </form>
  );

  const renderDiscoverPublicClubsPanel = () => {
    const existingMemberIds = new Set(
      canManageMultipleClubs
        ? userActiveClubs.map((c) => c.id)
        : activeClubId
        ? [activeClubId]
        : []
    );

    return (
      <div className="p-5 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleLoadPublicClubs(publicSearchInput);
          }}
          className="space-y-2"
        >
          <label
            htmlFor="public-club-search"
            className="block text-xs font-bold text-[#231915] dark:text-[#F5EFE1]"
          >
            Buscar clubes abertos
          </label>
          <div className="flex gap-2">
            <input
              id="public-club-search"
              type="text"
              value={publicSearchInput}
              onChange={(e) => setPublicSearchInput(e.target.value)}
              placeholder="Nome ou tema (ex.: fantasia, clássicos...)"
              className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border-2 border-[#231915]/30 bg-white text-xs sm:text-sm text-[#231915] dark:border-[#8FA396]/35 dark:bg-[#232C27] dark:text-[#F5EFE1]"
            />
            <button
              type="submit"
              disabled={publicClubsLoading}
              className="min-h-[44px] px-4 py-2 rounded-xl border-2 border-[#231915] bg-[#f8d35c] text-[#231915] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 dark:border-[#231B15]"
            >
              {publicClubsLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              <span>Buscar</span>
            </button>
          </div>
        </form>

        {publicClubsLoading ? (
          <div className="p-6 rounded-xl border border-[#231915]/20 bg-[#fdf9ef] flex items-center justify-center gap-2 text-xs font-semibold text-[#554238] dark:border-[#8FA396]/25 dark:bg-[#1E2621] dark:text-[#C9C0AE]">
            <Loader2 className="w-4 h-4 animate-spin text-[#1f56d6] dark:text-[#82B7FF]" />
            <span>Procurando clubes abertos...</span>
          </div>
        ) : publicClubs.length === 0 ? (
          <div className="p-5 rounded-xl border-2 border-dashed border-[#231915]/25 bg-[#fdf9ef] text-center space-y-2 dark:border-[#8FA396]/35 dark:bg-[#1E2621]">
            <Globe className="w-6 h-6 text-[#554238]/60 mx-auto" />
            <p className="text-xs font-bold text-[#231915] dark:text-[#F5EFE1]">
              Nenhum clube público encontrado.
            </p>
            <p className="text-[11px] text-[#554238] dark:text-[#C9C0AE]">
              {publicSearchInput.trim()
                ? 'Tente outro termo ou limpe a busca para listar todos os clubes abertos.'
                : 'Seja o primeiro a fundar um clube público ou entre com um link de convite!'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {publicClubs.map((item) => {
              const isAlreadyIn =
                existingMemberIds.has(item.id) ||
                (cloudUser ? item.memberUids.includes(cloudUser.uid) : false);
              const isFull = item.memberCount >= item.maxMembers;
              const spotsOpen = Math.max(0, item.maxMembers - item.memberCount);
              const joiningThis = actionBusy === `join_public:${item.id}`;
              return (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl border-2 border-[#231915]/25 bg-[#fdf9ef] flex flex-col sm:flex-row sm:items-center gap-3 dark:border-[#8FA396]/35 dark:bg-[#1E2621]"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <ClubEmblemBadge emblemId={item.emblemId} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#ecfdf5] text-[#187a4e] border border-[#187a4e]/30 dark:bg-[#163326] dark:text-[#62D39A] dark:border-[#62D39A]/30">
                          <Globe className="w-2.5 h-2.5" />
                          <span>Público</span>
                        </span>
                        <span className="font-mono text-[11px] font-bold text-[#554238] tabular-nums dark:text-[#C9C0AE]">
                          {item.memberCount}/{item.maxMembers} ·{' '}
                          {isFull
                            ? 'Lotado'
                            : spotsOpen === 1
                            ? '1 vaga'
                            : `${spotsOpen} vagas`}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-[#231915] mt-0.5 truncate dark:text-[#F5EFE1]">
                        {item.name}
                      </h3>
                      {item.description && (
                        <p className="text-xs text-[#554238] line-clamp-2 mt-0.5 dark:text-[#C9C0AE]">
                          {item.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={actionBusy !== null || isFull || isAlreadyIn}
                    onClick={() => void handleJoinPublicClub(item)}
                    className="min-h-[42px] px-4 py-2 rounded-xl border-2 border-[#231915] bg-[#187a4e] text-[#fdf9ef] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 dark:border-[#64766B]"
                  >
                    {joiningThis ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UserPlus className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isAlreadyIn
                        ? 'Você já participa'
                        : isFull
                        ? 'Clube lotado'
                        : 'Entrar no clube'}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="p-3 rounded-xl border border-[#231915]/15 bg-[#f9f1de] flex items-start gap-2 text-[11px] text-[#554238] dark:border-[#8FA396]/25 dark:bg-[#212A25] dark:text-[#C9C0AE]">
          <Shield className="w-3.5 h-3.5 text-[#187a4e] shrink-0 mt-0.5 dark:text-[#62D39A]" />
          <span>
            Apenas clubes marcados como <strong>públicos</strong> aparecem
            aqui. Clubes configurados como <strong>apenas por convite</strong>{' '}
            permanecem ocultos da busca.
          </span>
        </div>
      </div>
    );
  };

  const renderInviteJoinPanel = () => (
    <div className="p-5 space-y-4">
      <div className="space-y-2">
        <label
          htmlFor="invite-input"
          className="block text-xs font-bold text-[#231915] dark:text-[#F5EFE1]"
        >
          Cole o link ou código do convite recebido
        </label>
        <div className="flex gap-2">
          <input
            id="invite-input"
            type="text"
            value={inviteInput}
            onChange={(e) => setInviteInput(e.target.value)}
            placeholder="https://.../?invite=inv_..."
            className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border-2 border-[#231915]/30 bg-white text-xs sm:text-sm text-[#231915] dark:border-[#8FA396]/35 dark:bg-[#232C27] dark:text-[#F5EFE1]"
          />
          <button
            type="button"
            disabled={invitePreviewBusy || !inviteInput.trim()}
            onClick={() => void handleLookupInvite(inviteInput)}
            className="min-h-[44px] px-4 py-2 rounded-xl border-2 border-[#231915] bg-[#f8d35c] text-[#231915] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 dark:border-[#231B15]"
          >
            {invitePreviewBusy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <span>Verificar</span>
            )}
          </button>
        </div>
      </div>

      {invitePreviewBusy && (
        <div className="p-4 rounded-xl border border-[#231915]/20 bg-[#fdf9ef] flex items-center justify-center gap-2 text-xs font-semibold text-[#554238] dark:border-[#8FA396]/25 dark:bg-[#1E2621] dark:text-[#C9C0AE]">
          <Loader2 className="w-4 h-4 animate-spin text-[#1f56d6] dark:text-[#82B7FF]" />
          <span>Verificando convite...</span>
        </div>
      )}

      {!invitePreviewBusy && invitePreview && (
        <>
          {invitePreview.status === 'not_found' && (
            <div className="p-4 rounded-xl border-2 border-[#d63628]/40 bg-[#fef2f2] text-xs text-[#7f1d1d] font-semibold dark:bg-[#381B1B] dark:text-[#FF8A7A]">
              Convite não encontrado. Confira se colou o link completo ou peça
              um novo convite ao fundador do clube.
            </div>
          )}

          {invitePreview.status === 'revoked' && (
            <div className="p-4 rounded-xl border-2 border-[#d63628]/40 bg-[#fef2f2] text-xs text-[#7f1d1d] space-y-1 dark:bg-[#381B1B] dark:text-[#FF8A7A]">
              <p className="font-bold">Convite revogado</p>
              <p>
                Este link para{' '}
                <strong>{invitePreview.invite.clubName}</strong> foi revogado
                pelo fundador e não pode mais ser usado.
              </p>
            </div>
          )}

          {invitePreview.status === 'expired' && (
            <div className="p-4 rounded-xl border-2 border-[#e5a00d] bg-[#fef9c3] text-xs text-[#231915] space-y-1 dark:text-[#F5EFE1]">
              <p className="font-bold">Convite expirado</p>
              <p>
                O prazo deste convite para{' '}
                <strong>{invitePreview.invite.clubName}</strong> terminou em{' '}
                {formatDateTimePtBr(invitePreview.invite.expiresAt)}. Peça um
                novo link ao fundador.
              </p>
            </div>
          )}

          {invitePreview.status === 'valid' && (
            <div className="p-4 rounded-xl border-2 border-[#187a4e] bg-[#ecfdf5] space-y-4 dark:border-[#62D39A] dark:bg-[#163326]">
              <div className="flex items-center gap-3">
                <ClubEmblemBadge
                  emblemId={invitePreview.invite.clubEmblemId}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-[#187a4e] uppercase dark:text-[#62D39A]">
                    Convite válido
                  </p>
                  <h3 className="font-display text-lg font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                    {invitePreview.invite.clubName}
                  </h3>
                  <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
                    Convidado por{' '}
                    <strong>{invitePreview.invite.founderNickname}</strong> ·
                    Válido até{' '}
                    {formatDateTimePtBr(invitePreview.invite.expiresAt)}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl border border-[#187a4e]/30 bg-white/80 flex items-center gap-3 dark:border-[#62D39A]/30 dark:bg-[#232C27]/80">
                <PawnAvatar pawnId={profile.pawnId} size="sm" isCurrentUser={true} />
                <div className="min-w-0 text-xs">
                  <p className="font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                    Solicitando como: {profile.name}
                  </p>
                  <p className="text-[11px] text-[#554238] dark:text-[#C9C0AE]">
                    A entrada só acontece após aprovação do fundador.
                  </p>
                </div>
              </div>

              <div className="flex gap-2">
                {pendingInviteToken && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearPendingInvite();
                      setInvitePreview(null);
                      setInviteInput('');
                    }}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border-2 border-[#231915]/30 bg-[#fdf9ef] text-xs font-bold text-[#554238] cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#1E2621] dark:text-[#C9C0AE]"
                  >
                    Dispensar
                  </button>
                )}
                <button
                  type="button"
                  disabled={actionBusy !== null}
                  onClick={() => void handleSubmitJoinRequest()}
                  className="flex-1 min-h-[46px] board-button bg-[#187a4e] text-[#fdf9ef] px-4 py-2 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {actionBusy === 'request_join' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UserPlus className="w-4 h-4" />
                  )}
                  <span>Solicitar participação</span>
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );

  const renderSoloRhythmPanel = () => (
    <div data-testid="club-solo-rhythm-panel" className="bg-[#FAF5E8] dark:bg-[#1B221E]">
      <div className="px-4 py-2.5 bg-[#F2EBD9] border-b-2 border-[#231B15]/15 flex items-center justify-between gap-2 dark:bg-[#212A25] dark:border-[#8FA396]/25">
        <button
          type="button"
          data-testid="club-rhythm-back-button"
          onClick={() => setActiveClubSection('overview')}
          className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#231B15]/30 bg-[#FAF5E8] hover:bg-[#F5CE52] text-xs font-extrabold text-[#231B15] inline-flex items-center gap-1.5 cursor-pointer transition-colors dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:text-[#F5EFE1]"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Voltar para Clubes</span>
        </button>
        <span className="text-xs font-bold text-[#5C4C40] dark:text-[#C9C0AE]">
          Ritmo &amp; Calendário
        </span>
      </div>
      {streakSummary ? (
        <ReadingStatisticsSection
          streak={streakSummary}
          embedded
          onNavigateToRead={() => onNavigate('timer')}
        />
      ) : (
        <div className="p-6 text-center text-xs font-semibold text-[#5C4C40] dark:text-[#C9C0AE]">
          Registre sua primeira leitura para acompanhar seu ritmo e calendário mensal.
        </div>
      )}
    </div>
  );

  // ===========================================================================
  // RENDER 0: Signed Out / Local Mode (Full Ritmo, Desafios & Coleções access!)
  // ===========================================================================
  if (!cloudUser) {
    return (
      <div className="min-h-full bg-[#FAF5E8] text-[#231B15] dark:bg-[#121714] dark:text-[#F5EFE1]">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          <section className="collectible-card rounded-2xl overflow-hidden parchment-surface">
            <div className="px-5 py-4 bg-[#145338] text-[#FAF5E8] border-b-2 border-[#231B15] flex items-center gap-3 dark:border-[#64766B]">
              <div className="w-11 h-11 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] flex items-center justify-center shadow-[0_3px_0_#231B15] shrink-0 dark:border-[#231B15] dark:shadow-[0_3px_0_#080B09]">
                <Users className="w-5 h-5 shrink-0" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[#F5CE52]">
                  Modo local · Ritmo, Desafios e Coleções livres
                </p>
                <h1 className="font-display text-2xl font-bold leading-tight break-words [text-wrap:balance]">
                  Clubes de Aventura
                </h1>
              </div>
            </div>

            {activeClubSection === 'rhythm' ? (
              renderSoloRhythmPanel()
            ) : (
              <div className="p-5 space-y-5 bg-[#FAF5E8] dark:bg-[#1B221E]">
                {pendingInviteToken && (
                  <div className="p-4 rounded-xl border-2 border-[#145338] bg-[#EAF5EE] space-y-2 dark:border-[#62D39A] dark:bg-[#163326]">
                    <div className="flex items-start gap-2.5">
                      <Sparkles className="w-5 h-5 text-[#145338] shrink-0 mt-0.5 dark:text-[#62D39A]" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-[#145338] dark:text-[#62D39A]">
                          Você recebeu um convite para um Clube!
                        </p>
                        <p className="text-xs text-[#231B15] mt-0.5 leading-relaxed dark:text-[#F5EFE1]">
                          Entre com sua conta Google abaixo. Seu convite ficará
                          guardado automaticamente durante o login para você
                          solicitar entrada ao fundador.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-center -space-x-2 py-1">
                  {PAWNS.map((pawn) => (
                    <PawnAvatar key={pawn.id} pawnId={pawn.id} size="md" />
                  ))}
                </div>

                <p className="text-sm text-[#3F3229] leading-relaxed text-center dark:text-[#C9C0AE]">
                  Reúna até {CLUB_MAX_MEMBERS} amigos para acompanhar leituras,
                  rankings amigáveis e livro em comum. Sem clube ou no modo
                  local, seu Ritmo, Desafios e Coleções continuam completos nos
                  atalhos do Perfil.
                </p>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={onSignInGoogle}
                    className="w-full min-h-[48px] board-button bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] px-4 py-2.5 rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
                  >
                    {authBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <LogIn className="w-4 h-4" />
                    )}
                    <span>
                      {pendingInviteToken
                        ? 'Entrar com Google e ver convite'
                        : 'Entrar com Google para acessar Clubes'}
                    </span>
                  </button>

                  {showRedirectFallback && (
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={onSignInGoogleRedirect}
                      className="w-full min-h-[44px] rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] text-[#231B15] px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer dark:border-[#64766B] dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Usar login por redirecionamento</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onNavigate('board')}
                    className="w-full min-h-[44px] rounded-xl border-2 border-[#231B15]/25 bg-[#F2EBD9] text-[#231B15] px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer hover:border-[#231B15] dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                  >
                    <Compass className="w-4 h-4" />
                    <span>Voltar para minha Jornada</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // RENDER 1: Loading Initial Membership (keeps Ritmo, Desafios & Coleções live)
  // ===========================================================================
  if (membershipLoading && !membership) {
    return (
      <div className="min-h-full bg-[#FAF5E8] text-[#231B15] dark:bg-[#121714] dark:text-[#F5EFE1]">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <section className="collectible-card rounded-2xl overflow-hidden parchment-surface">
            {activeClubSection === 'rhythm' ? (
              renderSoloRhythmPanel()
            ) : (
              <div className="p-8 flex flex-col items-center gap-3 text-center">
                <Loader2 className="w-7 h-7 animate-spin text-[#145338] dark:text-[#62D39A]" />
                <p className="font-display text-base font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  Consultando seu Clube de Aventura...
                </p>
                <p className="text-xs text-[#5C4C40] dark:text-[#C9C0AE]">
                  Sincronizando participação com a nuvem.
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // RENDER 2: Active Club View (Founder or Member)
  // ===========================================================================
  if (activeClubId) {
    const spotsUsed = club ? club.memberCount : members.length;
    const spotsLeft = Math.max(0, CLUB_MAX_MEMBERS - spotsUsed);
    const pendingCount = pendingRequests.length;

    return (
      <div className="min-h-full bg-[#FAF5E8] text-[#231B15] dark:bg-[#121714] dark:text-[#F5EFE1]">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
        {displayClubError && (
          <div className="p-3.5 rounded-xl border-2 border-[#d63628] bg-[#fef2f2] text-[#7f1d1d] text-xs font-semibold flex items-start justify-between gap-2 dark:border-[#FF8A7A] dark:bg-[#381B1B] dark:text-[#FF8A7A]">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#d63628] dark:text-[#FF8A7A]" />
              <span>{displayClubError}</span>
            </div>
            <button
              type="button"
              onClick={() => setClubError(null)}
              aria-label="Fechar aviso"
              className="p-0.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {incomingNudges.length > 0 && (
          <ClubNudgeBanner
            nudges={incomingNudges}
            members={members}
            clubName={club?.name ?? null}
            onStartReading={() => {
              if (onReadFromClubNudge) {
                onReadFromClubNudge();
              } else {
                onNavigate('timer');
              }
            }}
            onDismiss={() => onDismissClubNudges?.()}
          />
        )}

        {/* 1. TOPO: Meus clubes + botão Novo + seleção limpa sem barras de rolagem cinzas */}
        {(() => {
          const activeClubsCount = Math.max(
            clubSlotEligibility.totalClubsCount,
            userActiveClubs.length || (club ? 1 : 0)
          );
          const maxClubsCap = clubSlotEligibility.maxTotalClubs;
          const reachedClubLimit =
            !clubSlotEligibility.canCreateOwnClub &&
            !clubSlotEligibility.canJoinExternalClub;
          const activeClubSummary =
            userActiveClubs.find((c) => c.id === activeClubId) ?? club ?? null;
          const defaultAddMode: 'create' | 'discover' =
            clubSlotEligibility.canCreateOwnClub ? 'create' : 'discover';
          const isFreeLockedAdd = !canManageMultipleClubs && reachedClubLimit;

          return (
            <section
              aria-label="Meus clubes e seletor de clube ativo"
              data-testid="club-multi-switcher"
              className="rounded-2xl border-2 border-[#231B15]/20 bg-[#F2EBD9] p-3 space-y-2 dark:border-[#8FA396]/25 dark:bg-[#212A25]"
            >
              {/* Top row: Meus clubes + botão Novo */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Users
                      className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-extrabold text-[#231B15] whitespace-nowrap tabular-nums dark:text-[#F5EFE1]">
                      Meus clubes ({activeClubsCount}/{maxClubsCap})
                    </span>
                  </div>
                  {canManageMultipleClubs && !clubSlotEligibility.isMultiClubCreator && (
                    <span className="text-[11px] font-semibold text-[#5C4C40] tabular-nums dark:text-[#C9C0AE]">
                      Próprio: {clubSlotEligibility.ownClubsCount}/1 · Externo:{' '}
                      {clubSlotEligibility.externalClubsCount}/1
                    </span>
                  )}
                  {switchingClubBusy && (
                    <Loader2
                      className="w-3.5 h-3.5 animate-spin text-[#145338] shrink-0 dark:text-[#62D39A]"
                      aria-label="Alternando clube"
                    />
                  )}
                </div>

                {isFreeLockedAdd ? (
                  <button
                    type="button"
                    data-testid="club-premium-dual-slot-cta"
                    aria-label="Novo clube (desbloquear 2 clubes no Premium)"
                    title="No plano Free você participa de 1 clube. Conheça o Premium para ter 1 clube próprio + 1 externo."
                    onClick={() => onRequestPremium?.('dual_clubs')}
                    className="min-h-[36px] px-3 py-1 rounded-lg border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e5bd3d] active:translate-y-0.5 text-[#231B15] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-[0_2px_0_#231B15] shrink-0 whitespace-nowrap dark:border-[#231B15] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:shadow-[0_2px_0_#080B09]"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Novo</span>
                    <Crown className="w-3 h-3 text-[#92400E] shrink-0 dark:text-[#F7D463]" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="club-new-button"
                    disabled={reachedClubLimit}
                    aria-label="Criar ou entrar em novo clube"
                    title={
                      reachedClubLimit
                        ? `Limite de ${maxClubsCap} clubes atingido`
                        : clubSlotEligibility.canCreateOwnClub &&
                          !clubSlotEligibility.canJoinExternalClub
                        ? 'Criar seu clube próprio'
                        : !clubSlotEligibility.canCreateOwnClub &&
                          clubSlotEligibility.canJoinExternalClub
                        ? 'Entrar em 1 clube de outro usuário'
                        : 'Criar novo clube ou entrar em outro'
                    }
                    onClick={() => {
                      setClubError(null);
                      setCreatorAddModalMode(defaultAddMode);
                    }}
                    className="min-h-[36px] px-3 py-1 rounded-lg border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e5bd3d] active:translate-y-0.5 text-[#231B15] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-[0_2px_0_#231B15] disabled:opacity-50 disabled:shadow-none shrink-0 whitespace-nowrap dark:border-[#231B15] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:shadow-[0_2px_0_#080B09]"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {reachedClubLimit ? `Limite ${activeClubsCount}/${maxClubsCap}` : 'Novo'}
                    </span>
                  </button>
                )}
              </div>

              {/* Active club display & switcher (zero horizontal clipping or ugly gray scrollbar on mobile) */}
              {userActiveClubs.length <= 1 ? (
                activeClubSummary && (
                  <div className="px-2.5 py-1.5 rounded-xl border border-[#145338]/35 bg-[#FAF5E8] flex items-center gap-1.5 text-xs font-bold text-[#231B15] min-w-0 dark:border-[#62D39A]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]">
                    <Check
                      className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]"
                      aria-hidden="true"
                    />
                    {activeClubSummary.visibility === 'public' ? (
                      <Globe
                        className="w-3.5 h-3.5 text-[#5C4C40] shrink-0 dark:text-[#C9C0AE]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Lock
                        className="w-3.5 h-3.5 text-[#5C4C40] shrink-0 dark:text-[#C9C0AE]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate">{activeClubSummary.name}</span>
                    <span className="text-[10.5px] font-semibold text-[#145338] shrink-0 ml-auto dark:text-[#62D39A]">
                      {activeClubSummary.founderUid === cloudUser?.uid
                        ? 'Seu clube · Ativo'
                        : 'Externo · Ativo'}
                    </span>
                  </div>
                )
              ) : userActiveClubs.length <= 3 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {userActiveClubs.map((c) => {
                    const isCurrent = c.id === activeClubId;
                    const isOwnClub = c.founderUid === cloudUser?.uid;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={switchingClubBusy}
                        aria-pressed={isCurrent}
                        onClick={() => void onSwitchActiveClub(c.id)}
                        className={`max-w-full min-h-[36px] px-2.5 py-1.5 rounded-xl border-2 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                          isCurrent
                            ? 'border-[#231B15] bg-[#145338] text-[#FAF5E8] shadow-[0_2px_0_#231B15] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]'
                            : 'border-[#231B15]/25 bg-[#FAF5E8] text-[#231B15] hover:border-[#231B15] hover:bg-[#F5CE52]/25 dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]'
                        }`}
                      >
                        {isCurrent && (
                          <Check
                            className="w-3.5 h-3.5 text-[#F5CE52] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        {c.visibility === 'public' ? (
                          <Globe
                            className="w-3.5 h-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <Lock
                            className="w-3.5 h-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">{c.name}</span>
                        {!clubSlotEligibility.isMultiClubCreator && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-extrabold shrink-0 ${
                              isCurrent
                                ? 'bg-[#FAF5E8]/15 text-[#F5CE52] dark:bg-[#1B221E]/15'
                                : 'bg-[#F2EBD9] text-[#5C4C40] dark:bg-[#212A25] dark:text-[#C9C0AE]'
                            }`}
                          >
                            {isOwnClub ? 'Próprio' : 'Externo'}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    aria-expanded={clubSwitcherExpanded}
                    onClick={() => setClubSwitcherExpanded((v) => !v)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] hover:bg-[#FAF5E8]/90 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors dark:border-[#64766B] dark:bg-[#1B221E] dark:hover:bg-[#2B3630]"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <Check
                        className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]"
                        aria-hidden="true"
                      />
                      {activeClubSummary?.visibility === 'public' ? (
                        <Globe
                          className="w-3.5 h-3.5 text-[#5C4C40] shrink-0 dark:text-[#C9C0AE]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Lock
                          className="w-3.5 h-3.5 text-[#5C4C40] shrink-0 dark:text-[#C9C0AE]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="text-xs font-bold text-[#231B15] truncate dark:text-[#F5EFE1]">
                        {activeClubSummary?.name ?? 'Clube ativo'}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#145338] shrink-0 whitespace-nowrap dark:text-[#62D39A]">
                      <span>{clubSwitcherExpanded ? 'Fechar' : 'Trocar'}</span>
                      {clubSwitcherExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </span>
                  </button>

                  {clubSwitcherExpanded && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                      {userActiveClubs.map((c) => {
                        const isCurrent = c.id === activeClubId;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            disabled={switchingClubBusy}
                            aria-pressed={isCurrent}
                            onClick={() => {
                              setClubSwitcherExpanded(false);
                              if (!isCurrent) {
                                void onSwitchActiveClub(c.id);
                              }
                            }}
                            className={`w-full min-h-[38px] px-3 py-1.5 rounded-xl border-2 text-xs font-bold flex items-center justify-between gap-2 text-left transition-colors cursor-pointer disabled:opacity-60 ${
                              isCurrent
                                ? 'border-[#231B15] bg-[#145338] text-[#FAF5E8] dark:border-[#64766B]'
                                : 'border-[#231B15]/20 bg-[#FAF5E8] text-[#231B15] hover:border-[#231B15] hover:bg-[#F5CE52]/25 dark:border-[#8FA396]/25 dark:bg-[#1B221E] dark:text-[#F5EFE1]'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              {c.visibility === 'public' ? (
                                <Globe
                                  className="w-3.5 h-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Lock
                                  className="w-3.5 h-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="truncate">{c.name}</span>
                            </span>
                            {isCurrent && (
                              <Check
                                className="w-3.5 h-3.5 text-[#F5CE52] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {pendingClubId && (
                <div className="px-2.5 py-1.5 rounded-lg border border-[#D9910F] bg-[#F5CE52]/30 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#231B15] dark:text-[#F5EFE1]">
                  <span>
                    Pedido pendente em{' '}
                    <strong>
                      {membership?.pendingClubName || 'outro clube'}
                    </strong>
                    .
                  </span>
                  <button
                    type="button"
                    disabled={actionBusy !== null}
                    onClick={() => void handleCancelPendingRequest()}
                    className="px-2 py-0.5 rounded-md border border-[#231B15]/30 bg-[#FAF5E8] font-bold text-[#7f1d1d] cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#FF8A7A]"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </section>
          );
        })()}

        {/* 2. IDENTIDADE DO CLUBE + BOTÕES SOMENTE ÍCONE (Convites / Gerenciar / Editar ou Sair) */}
        <section className="collectible-card rounded-2xl overflow-hidden bg-[#FAF5E8] dark:bg-[#1B221E]">
          <div
            data-testid="club-identity-header"
            className="px-3.5 py-2.5 sm:px-4 sm:py-3 bg-[#145338] text-[#FAF5E8] border-b-2 border-[#231B15] dark:border-[#64766B]"
          >
            {clubLoading && !club ? (
              <div className="flex items-center gap-2.5 py-1">
                <Loader2
                  className="w-4 h-4 animate-spin text-[#F5CE52] shrink-0"
                  aria-hidden="true"
                />
                <span className="text-xs sm:text-sm font-semibold">
                  Carregando dados do clube...
                </span>
              </div>
            ) : club ? (
              <div className="space-y-2">
                {/* Linha superior: Emblema compacto + Título com largura ampla e quebra limpa */}
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="shrink-0">
                    <ClubEmblemBadge emblemId={club.emblemId} size="sm" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h1
                      data-testid="club-identity-title"
                      className="font-display text-base sm:text-lg font-bold leading-snug tracking-tight text-[#FAF5E8] break-words [text-wrap:balance]"
                    >
                      {club.name}
                    </h1>
                  </div>
                </div>

                {/* Linha inferior: Metadados do clube + Ações somente ícone compactas */}
                <div className="pt-2 border-t border-[#FAF5E8]/15 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5">
                  <p
                    data-testid="club-identity-meta"
                    className="text-[11px] sm:text-xs font-semibold text-[#FAF5E8]/85 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums min-w-0"
                  >
                    <span className="text-[#F5CE52] font-bold">
                      {isFounder ? 'Fundador' : 'Participante'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {club.visibility === 'public'
                        ? 'Público'
                        : 'Apenas convite'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {spotsUsed}/{CLUB_MAX_MEMBERS} leitores
                    </span>
                  </p>

                  {/* Compact Icon-Only Club Action Buttons (no visible text, accessible aria-label & title) */}
                  <div
                    data-testid="club-icon-actions"
                    className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 ml-auto"
                  >
                    {isFounder ? (
                      <>
                        <button
                          type="button"
                          data-testid="club-action-invites"
                          aria-label="Convites do clube"
                          title={
                            spotsLeft === 0
                              ? 'Convites do clube (lotado)'
                              : pendingCount > 0
                              ? `Convites do clube (${pendingCount} pendentes)`
                              : 'Convites do clube'
                          }
                          aria-pressed={activeClubSection === 'invites'}
                          onClick={() =>
                            setActiveClubSection((prev) =>
                              prev === 'invites' ? 'overview' : 'invites'
                            )
                          }
                          className={`relative w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-lg border flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52] ${
                            activeClubSection === 'invites'
                              ? 'border-[#231B15] bg-[#F5CE52] text-[#231B15] shadow-[0_2px_0_#231B15] dark:border-[#231B15] dark:shadow-[0_2px_0_#080B09]'
                              : 'border-[#FAF5E8]/35 bg-[#FAF5E8]/12 hover:bg-[#F5CE52] hover:text-[#231B15] hover:border-[#231B15] text-[#FAF5E8] dark:bg-[#1B221E]/12 dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:hover:text-[#F5EFE1]'
                          }`}
                        >
                          <UserPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
                          {pendingCount > 0 && (
                            <span
                              aria-hidden="true"
                              className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-0.5 rounded-full bg-[#D63B27] text-[#FAF5E8] border border-[#231B15] font-mono text-[9px] font-bold flex items-center justify-center tabular-nums dark:border-[#64766B]"
                            >
                              {pendingCount}
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          data-testid="club-action-manage"
                          aria-label="Gerenciar clube"
                          title="Gerenciar clube"
                          aria-pressed={activeClubSection === 'manage'}
                          onClick={() =>
                            setActiveClubSection((prev) =>
                              prev === 'manage' ? 'overview' : 'manage'
                            )
                          }
                          className={`w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-lg border flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52] ${
                            activeClubSection === 'manage'
                              ? 'border-[#231B15] bg-[#F5CE52] text-[#231B15] shadow-[0_2px_0_#231B15] dark:border-[#231B15] dark:shadow-[0_2px_0_#080B09]'
                              : 'border-[#FAF5E8]/35 bg-[#FAF5E8]/12 hover:bg-[#F5CE52] hover:text-[#231B15] hover:border-[#231B15] text-[#FAF5E8] dark:bg-[#1B221E]/12 dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:hover:text-[#F5EFE1]'
                          }`}
                        >
                          <Settings className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          data-testid="club-action-edit"
                          aria-label="Editar clube"
                          title="Editar clube"
                          onClick={openEditClubModal}
                          className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-lg border border-[#FAF5E8]/35 bg-[#FAF5E8]/12 hover:bg-[#F5CE52] hover:text-[#231B15] hover:border-[#231B15] text-[#FAF5E8] flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52] dark:bg-[#1B221E]/12 dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:hover:text-[#F5EFE1]"
                        >
                          <Edit3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-testid="club-action-leave"
                        aria-label="Sair do clube"
                        title="Sair do clube"
                        onClick={() => setConfirmLeaveOpen(true)}
                        className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-lg border border-[#FAF5E8]/35 bg-[#FAF5E8]/12 hover:bg-[#D63B27] hover:border-[#231B15] text-[#FAF5E8] flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52] dark:bg-[#1B221E]/12"
                      >
                        <LogOut className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
                      </button>
                    )}

                    {profileDiffersFromClub && (
                      <button
                        type="button"
                        data-testid="club-action-sync-profile"
                        disabled={actionBusy !== null}
                        aria-label="Sincronizar apelido e peão no clube"
                        title="Atualiza seu apelido e peão exibidos no clube"
                        onClick={() => void handleSyncOwnClubProfile()}
                        className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-lg border border-[#F5CE52]/65 bg-[#FAF5E8]/15 hover:bg-[#F5CE52] hover:text-[#231B15] text-[#F5CE52] flex items-center justify-center cursor-pointer disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52] dark:bg-[#1B221E]/15 dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:hover:text-[#F5EFE1]"
                      >
                        {actionBusy === 'sync_profile' ? (
                          <Loader2
                            className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs sm:text-sm">Sincronizando clube...</p>
            )}
          </div>

          {/* Sub-section Return Bar when viewing Invites / Manage / Library / Rhythm / Members */}
          {activeClubSection !== 'overview' && activeClubSection !== 'ranking' && (
            <div className="px-4 py-2.5 bg-[#F2EBD9] border-b-2 border-[#231B15]/15 flex flex-wrap items-center justify-between gap-2 dark:bg-[#212A25] dark:border-[#8FA396]/25">
              <button
                type="button"
                onClick={() => setActiveClubSection('overview')}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#231B15]/30 bg-[#FAF5E8] hover:bg-[#F5CE52] text-xs font-extrabold text-[#231B15] inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:text-[#F5EFE1]"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Voltar ao clube</span>
              </button>
              <span className="text-xs font-bold text-[#5C4C40] dark:text-[#C9C0AE]">
                {activeClubSection === 'invites'
                  ? 'Convites e Pedidos'
                  : activeClubSection === 'manage'
                  ? 'Gerenciar Clube'
                  : 'Ritmo & Calendário'}
              </span>
            </div>
          )}

          {/* 3 & 4. VISÃO PRINCIPAL DO CLUBE: Bustos/Pódio (Ofensiva padrão) -> Livro em Comum -> Meta do Clube */}
          {(activeClubSection === 'overview' ||
            activeClubSection === 'ranking' ||
            (!isFounder && activeClubSection !== 'rhythm')) && (
            <div
              data-testid="club-primary-sequence"
              className="p-3.5 sm:p-4 space-y-4 bg-[#FAF5E8] dark:bg-[#1B221E]"
            >
              {/* Founder Pending Requests Notice (only when pending > 0) */}
              {isFounder && pendingCount > 0 && (
                <div className="p-3 rounded-xl border-2 border-[#D9910F] bg-[#F5CE52]/35 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#231B15] dark:text-[#F5EFE1]">
                    <UserPlus className="w-4 h-4 text-[#145338] shrink-0 dark:text-[#62D39A]" />
                    <span>
                      {pendingCount === 1
                        ? '1 amigo aguardando sua aprovação para entrar!'
                        : `${pendingCount} amigos aguardando sua aprovação!`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveClubSection('invites')}
                    className="px-3 py-1.5 rounded-lg border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] text-xs font-extrabold cursor-pointer dark:border-[#231B15]"
                  >
                    Ver pedidos →
                  </button>
                </div>
              )}

              {/* BLOCO 1: Bustos horizontais + Pódio (1º, 2º, 3º) + Demais participantes + Filtro discreto (Tempo / Ofensiva / Jornada) */}
              <ClubRankingSection
                embedded
                defaultCategory="streaks"
                currentUserUid={cloudUser.uid}
                members={members}
                rankingsByUid={rankingsByUid}
                rankingSyncStatus={clubRankingSyncStatus}
                todayKey={rankingTodayKey}
                nowMs={rankingNowMs}
                sharedBookCountByUid={sharedBookCountByUid}
                onSelectMember={(member) => setSelectedMemberShelfUid(member.uid)}
              />

              {/* BLOCO 2: Livro em Comum */}
              {club && (
                <div ref={commonBookBlockRef} data-testid="club-common-book-block">
                  <ClubChallengeBlock
                    displayMode="common_book_only"
                    currentUserUid={cloudUser.uid}
                    isFounder={isFounder}
                    members={members}
                    rankingsByUid={rankingsByUid}
                    todayKey={rankingTodayKey}
                    nowMs={rankingNowMs}
                    bonusClaimed={weeklyChallengeBonusClaimed}
                    onClaimBonus={onClaimWeeklyChallengeBonus}
                    commonBook={commonBook}
                    commonBookProgress={commonBookProgress}
                    commonBookSuggestions={commonBookSuggestions}
                    commonBookBonusClaimed={commonBookBonusClaimed}
                    commonBookBusy={commonBookBusy}
                    onClaimCommonBookBonus={onClaimCommonBookBonus}
                    onSaveCommonBook={onSaveCommonBook}
                    onClearCommonBook={onClearCommonBook}
                    onAddCommonBookSuggestion={onAddCommonBookSuggestion}
                    onDeleteCommonBookSuggestion={onDeleteCommonBookSuggestion}
                    onAddCommonBookToShelf={onAddCommonBookToShelf}
                    ownBooks={ownBooks}
                    onNavigateToRead={() => onNavigate('timer')}
                    onNavigateToShelf={() => onNavigate('library')}
                    externalActionRequest={commonBookActionRequest}
                  />
                </div>
              )}

              {/* BLOCO 3: Meta do Clube (meta coletiva/semanal logo abaixo do Livro em Comum) */}
              {club && (
                <div data-testid="club-weekly-goal-block">
                  <ClubChallengeBlock
                    displayMode="weekly_only"
                    currentUserUid={cloudUser.uid}
                    isFounder={isFounder}
                    members={members}
                    rankingsByUid={rankingsByUid}
                    todayKey={rankingTodayKey}
                    nowMs={rankingNowMs}
                    bonusClaimed={weeklyChallengeBonusClaimed}
                    onClaimBonus={onClaimWeeklyChallengeBonus}
                    commonBook={commonBook}
                    commonBookProgress={commonBookProgress}
                    commonBookSuggestions={commonBookSuggestions}
                    commonBookBonusClaimed={commonBookBonusClaimed}
                    commonBookBusy={commonBookBusy}
                    onClaimCommonBookBonus={onClaimCommonBookBonus}
                    onSaveCommonBook={onSaveCommonBook}
                    onClearCommonBook={onClearCommonBook}
                    onAddCommonBookSuggestion={onAddCommonBookSuggestion}
                    onDeleteCommonBookSuggestion={onDeleteCommonBookSuggestion}
                    onAddCommonBookToShelf={onAddCommonBookToShelf}
                    onNavigateToRead={() => onNavigate('timer')}
                    onRequestDefineCommonBook={
                      isFounder && onSaveCommonBook
                        ? () => handleRequestCommonBookAction('define')
                        : undefined
                    }
                    onRequestSuggestCommonBook={
                      !isFounder && onAddCommonBookSuggestion
                        ? () => handleRequestCommonBookAction('suggest')
                        : undefined
                    }
                  />
                </div>
              )}

              {/* Compact Collapsible Privacy Footer */}
              <div className="rounded-xl border border-[#231B15]/15 bg-[#F2EBD9]/55 overflow-hidden dark:border-[#8FA396]/25 dark:bg-[#212A25]/55">
                <button
                  type="button"
                  aria-expanded={privacyNoticeExpanded}
                  onClick={() => setPrivacyNoticeExpanded((v) => !v)}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[11px] font-semibold text-[#5C4C40] hover:text-[#231B15] cursor-pointer transition-colors dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
                >
                  <span className="flex items-center gap-1.5 min-w-0 truncate">
                    <Shield className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]" />
                    <span className="truncate">
                      Privacidade protegida · seus dados pessoais seguem privados
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[10.5px] font-bold text-[#145338] shrink-0 whitespace-nowrap dark:text-[#62D39A]">
                    <span>{privacyNoticeExpanded ? 'Ocultar' : 'Detalhes'}</span>
                    {privacyNoticeExpanded ? (
                      <ChevronUp className="w-3 h-3" />
                    ) : (
                      <ChevronDown className="w-3 h-3" />
                    )}
                  </span>
                </button>
                {privacyNoticeExpanded && (
                  <div className="px-3 pb-3 pt-2 border-t border-[#231B15]/10 dark:border-[#8FA396]/25">
                    <p className="text-[11px] text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
                      Enquanto você fizer parte do clube, seu apelido, personagem,
                      posição na trilha e resumos dos rankings aparecem
                      automaticamente para o grupo — e são removidos assim que
                      você sair. Livros só ficam visíveis quando marcados
                      individualmente na sua Estante para amigos e clubes;
                      e-mail, histórico detalhado e recompensas pessoais continuam
                      totalmente isolados.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION C: Personal Reading Rhythm, Streaks & Monthly Calendar + Pulso da Semana */}
          {activeClubSection === 'rhythm' && streakSummary && (
            <div className="space-y-3 bg-[#FAF5E8] dark:bg-[#1B221E]">
              <div
                aria-label="Pulso da Semana do Clube"
                className="mx-4 mt-4 p-3 rounded-2xl border-2 border-[#231B15]/20 bg-[#F2EBD9] space-y-2 dark:border-[#8FA396]/25 dark:bg-[#212A25]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold text-[#231B15] flex items-center gap-1 dark:text-[#F5EFE1]">
                    <Flame className="w-3.5 h-3.5 text-[#D63B27] fill-[#F5CE52] shrink-0 dark:text-[#FF8A7A]" />
                    <span>Pulso da Semana</span>
                  </span>
                  {weeklyPulse.weeklyTotalMinutes > 0 && (
                    <span className="text-[11px] font-bold text-[#145338] tabular-nums dark:text-[#62D39A]">
                      {weeklyPulse.formattedWeeklyTotal} no clube
                    </span>
                  )}
                </div>

                {weeklyPulse.hasActiveRace && weeklyPulse.raceSummary && (
                  <button
                    type="button"
                    onClick={() => setActiveClubSection('overview')}
                    className={`w-full text-left px-3 py-2 rounded-xl border border-[#231B15]/25 hover:border-[#231B15] transition-colors cursor-pointer flex items-center justify-between gap-2 dark:border-[#8FA396]/35 ${
                      weeklyPulse.raceSummary.tone === 'leading'
                        ? 'bg-[#F5CE52]/30'
                        : weeklyPulse.raceSummary.tone === 'tie'
                        ? 'bg-[#F5CE52]/40'
                        : 'bg-[#EAF5EE] dark:bg-[#163326]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0 text-xs font-extrabold text-[#231B15] dark:text-[#F5EFE1]">
                      <Trophy className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]" />
                      <span className="truncate">{weeklyPulse.raceSummary.headline}</span>
                    </span>
                    <span className="text-[11px] font-semibold text-[#5C4C40] shrink-0 dark:text-[#C9C0AE]">
                      {weeklyPulse.raceSummary.detail}
                    </span>
                  </button>
                )}
              </div>

              <ReadingStatisticsSection
                streak={streakSummary}
                embedded
                onNavigateToRead={() => onNavigate('timer')}
              />
            </div>
          )}

          {/* SECTION B: Founder Invites & Pending Join Requests */}
          {isFounder && activeClubSection === 'invites' && (
            <div className="p-4 sm:p-5 space-y-5">
              {/* Pending Join Requests */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-[#231915] flex items-center gap-2 dark:text-[#F5EFE1]">
                    <UserPlus className="w-4 h-4 text-[#1f56d6] dark:text-[#82B7FF]" />
                    <span>Solicitações pendentes ({pendingRequests.length})</span>
                  </h2>
                </div>

                {pendingRequests.length === 0 ? (
                  <div className="p-4 rounded-xl border-2 border-dashed border-[#231915]/20 bg-[#fdf9ef] text-center text-xs text-[#554238] dark:border-[#8FA396]/25 dark:bg-[#1E2621] dark:text-[#C9C0AE]">
                    Nenhuma solicitação aguardando no momento. Envie um link de
                    convite para seus amigos pelo WhatsApp!
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {pendingRequests.map((req) => {
                      const approveKey = `approve:${req.uid}`;
                      const rejectKey = `reject:${req.uid}`;
                      return (
                        <div
                          key={req.uid}
                          className="p-3.5 rounded-xl border-2 border-[#231915]/25 bg-[#fdf9ef] flex flex-wrap items-center justify-between gap-3 dark:border-[#8FA396]/35 dark:bg-[#1E2621]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <PawnAvatar pawnId={req.pawnId} size="sm" />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                                {req.nickname}
                              </p>
                              <p className="text-[11px] text-[#554238] dark:text-[#C9C0AE]">
                                Pediu entrada em {formatDateTimePtBr(req.createdAt)}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={actionBusy !== null || spotsLeft === 0}
                              onClick={() => void handleApproveRequest(req)}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg border-2 border-[#231915] bg-[#187a4e] text-[#fdf9ef] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 dark:border-[#64766B]"
                            >
                              {actionBusy === approveKey ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {spotsLeft === 0 ? 'Lotado' : 'Aprovar'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={actionBusy !== null}
                              onClick={() => void handleRejectRequest(req)}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg border-2 border-[#231915]/30 bg-[#f9f1de] text-[#7f1d1d] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 hover:border-[#d63628] dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#FF8A7A]"
                            >
                              {actionBusy === rejectKey ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <X className="w-3.5 h-3.5" />
                              )}
                              <span>Recusar</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <hr className="border-[#231915]/15 dark:border-[#8FA396]/25" />

              {/* Invite Generation & Active Links */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-[#231915] flex items-center gap-2 dark:text-[#F5EFE1]">
                    <Link2 className="w-4 h-4 text-[#187a4e] dark:text-[#62D39A]" />
                    <span>Links de Convite</span>
                  </h2>

                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Validade do convite"
                      value={inviteTtlDays}
                      onChange={(e) => setInviteTtlDays(Number(e.target.value))}
                      className="min-h-[38px] px-2.5 py-1 rounded-lg border-2 border-[#231915]/30 bg-[#fdf9ef] text-xs font-bold text-[#231915] dark:border-[#8FA396]/35 dark:bg-[#1E2621] dark:text-[#F5EFE1]"
                    >
                      <option value={3}>Validade: 3 dias</option>
                      <option value={7}>Validade: 7 dias</option>
                      <option value={14}>Validade: 14 dias</option>
                    </select>

                    <button
                      type="button"
                      disabled={actionBusy !== null || spotsLeft === 0}
                      onClick={() => void handleGenerateInvite()}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg border-2 border-[#231915] bg-[#f8d35c] text-[#231915] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 dark:border-[#231B15]"
                    >
                      {actionBusy === 'generate_invite' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      <span>Gerar link</span>
                    </button>
                  </div>
                </div>

                <p className="text-xs text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                  O convite permite que o amigo solicite entrada no clube. Ele
                  não concede acesso automático nem revela os membros antes da
                  sua aprovação.
                </p>

                {activeInvites.length === 0 ? (
                  <div className="p-4 rounded-xl border-2 border-dashed border-[#231915]/20 bg-[#fdf9ef] text-center text-xs text-[#554238] dark:border-[#8FA396]/25 dark:bg-[#1E2621] dark:text-[#C9C0AE]">
                    Nenhum convite ativo no momento. Clique em{' '}
                    <strong>Gerar link</strong> para convidar amigos pelo
                    WhatsApp.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {activeInvites.map((inv) => {
                      const inviteUrl = buildClubInviteUrl(inv.token);
                      const whatsappUrl = buildWhatsAppInviteUrl(
                        inv.clubName,
                        inviteUrl
                      );
                      const isRevoking = actionBusy === `revoke:${inv.token}`;
                      return (
                        <div
                          key={inv.token}
                          className="p-3.5 rounded-xl border-2 border-[#231915]/25 bg-[#fdf9ef] space-y-3 dark:border-[#8FA396]/35 dark:bg-[#1E2621]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#187a4e] dark:text-[#62D39A]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Convite ativo</span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#554238] dark:text-[#C9C0AE]">
                              <Clock className="w-3.5 h-3.5" />
                              <span>
                                Válido até {formatDateTimePtBr(inv.expiresAt)}
                              </span>
                            </span>
                          </div>

                          <input
                            type="text"
                            readOnly
                            value={inviteUrl}
                            onFocus={(e) => e.currentTarget.select()}
                            aria-label="Link de convite"
                            className="w-full px-3 py-2 rounded-lg border border-[#231915]/25 bg-[#f9f1de] font-mono text-[11px] text-[#231915] dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                          />

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleCopyInviteLink(inv.token)}
                              className="flex-1 min-w-[110px] min-h-[40px] px-3 py-1.5 rounded-lg border-2 border-[#231915] bg-[#fdf9ef] text-[#231915] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#ebdcb9] dark:border-[#64766B] dark:bg-[#1E2621] dark:text-[#F5EFE1] dark:hover:bg-[#324038]"
                            >
                              {copiedToken === inv.token ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-[#187a4e] dark:text-[#62D39A]" />
                                  <span>Copiado!</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copiar link</span>
                                </>
                              )}
                            </button>

                            <a
                              href={whatsappUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex-1 min-w-[120px] min-h-[40px] px-3 py-1.5 rounded-lg border-2 border-[#231915] bg-[#187a4e] text-[#fdf9ef] text-xs font-bold flex items-center justify-center gap-1.5 dark:border-[#64766B]"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>

                            {typeof navigator !== 'undefined' &&
                              Boolean(navigator.share) && (
                                <button
                                  type="button"
                                  onClick={() => void handleNativeShareInvite(inv)}
                                  className="min-h-[40px] px-3 py-1.5 rounded-lg border-2 border-[#231915] bg-[#1f56d6] text-[#fdf9ef] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer dark:border-[#64766B]"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Compartilhar</span>
                                </button>
                              )}

                            <button
                              type="button"
                              disabled={actionBusy !== null}
                              onClick={() => void handleRevokeInvite(inv.token)}
                              className="min-h-[40px] px-3 py-1.5 rounded-lg border-2 border-[#d63628]/40 bg-[#fef2f2] text-[#991b1b] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 hover:border-[#d63628] dark:bg-[#381B1B] dark:text-[#FF8A7A]"
                            >
                              {isRevoking ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5" />
                              )}
                              <span>Revogar</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {inactiveInvites.length > 0 && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowExpiredInvites((v) => !v)}
                      className="text-xs font-bold text-[#554238] hover:underline cursor-pointer dark:text-[#C9C0AE]"
                    >
                      {showExpiredInvites
                        ? 'Ocultar convites revogados/expirados'
                        : `Ver convites revogados ou expirados (${inactiveInvites.length})`}
                    </button>

                    {showExpiredInvites && (
                      <div className="mt-2 space-y-1.5">
                        {inactiveInvites.map((inv) => (
                          <div
                            key={inv.token}
                            className="p-2.5 rounded-lg border border-[#231915]/15 bg-[#f9f1de]/70 flex items-center justify-between gap-2 text-[11px] text-[#554238] dark:border-[#8FA396]/25 dark:bg-[#212A25]/70 dark:text-[#C9C0AE]"
                          >
                            <span className="font-mono truncate">
                              {inv.token.slice(0, 14)}…
                            </span>
                            <span className="font-bold shrink-0">
                              {inv.status === 'revoked'
                                ? 'Revogado'
                                : 'Expirado'}{' '}
                              · {formatDatePtBr(inv.expiresAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION C: Founder Governance & Safe Exit */}
          {isFounder && activeClubSection === 'manage' && club && (
            <div className="p-4 sm:p-5 space-y-4">
              {/* Transfer Leadership */}
              <div className="p-4 rounded-xl border-2 border-[#231915]/20 bg-[#fdf9ef] space-y-3 dark:border-[#8FA396]/25 dark:bg-[#1E2621]">
                <div className="flex items-start gap-2.5">
                  <ArrowRightLeft className="w-4 h-4 text-[#1f56d6] shrink-0 mt-0.5 dark:text-[#82B7FF]" />
                  <div>
                    <h3 className="text-sm font-bold text-[#231915] dark:text-[#F5EFE1]">
                      Transferir liderança do clube
                    </h3>
                    <p className="text-xs text-[#554238] mt-0.5 leading-relaxed dark:text-[#C9C0AE]">
                      Para sair mantendo o clube ativo para os amigos, transfira
                      a administração para outro participante primeiro. Você
                      passará a ser participante comum.
                    </p>
                  </div>
                </div>

                {otherMembers.length === 0 ? (
                  <p className="text-xs font-semibold text-[#554238]/80 bg-[#f9f1de] p-2.5 rounded-lg dark:bg-[#212A25]">
                    Convide e aprove ao menos um participante para poder
                    transferir a liderança.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Escolher novo fundador"
                      value={transferTargetUid}
                      onChange={(e) => setTransferTargetUid(e.target.value)}
                      className="flex-1 min-w-[180px] min-h-[42px] px-3 py-2 rounded-xl border-2 border-[#231915]/30 bg-[#f9f1de] text-xs font-bold text-[#231915] dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                    >
                      <option value="">Escolha o novo fundador...</option>
                      {otherMembers.map((m) => (
                        <option key={m.uid} value={m.uid}>
                          {m.nickname}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={!transferTargetUid || actionBusy !== null}
                      onClick={() => setConfirmTransferOpen(true)}
                      className="min-h-[42px] px-4 py-2 rounded-xl border-2 border-[#231915] bg-[#1f56d6] text-[#fdf9ef] text-xs font-bold cursor-pointer disabled:opacity-50 dark:border-[#64766B]"
                    >
                      Transferir liderança
                    </button>
                  </div>
                )}
              </div>

              {/* Dissolve / Close Club */}
              <div className="p-4 rounded-xl border-2 border-[#d63628]/45 bg-[#fef2f2] space-y-3 dark:bg-[#381B1B]">
                <div className="flex items-start gap-2.5">
                  <Trash2 className="w-4 h-4 text-[#d63628] shrink-0 mt-0.5 dark:text-[#FF8A7A]" />
                  <div>
                    <h3 className="text-sm font-bold text-[#7f1d1d] dark:text-[#FF8A7A]">
                      Encerrar clube
                    </h3>
                    <p className="text-xs text-[#7f1d1d]/85 mt-0.5 leading-relaxed">
                      Fecha este clube definitivamente, revoga seus convites e
                      libera todos os participantes para criar ou entrar em
                      outro clube. Nenhum progresso individual de leitura será
                      afetado.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={actionBusy !== null}
                  onClick={() => {
                    setDissolveConfirmText('');
                    setConfirmDissolveOpen(true);
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-xl border-2 border-[#d63628] bg-[#d63628] text-[#fdf9ef] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 dark:border-[#FF8A7A]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Encerrar clube permanentemente</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Edit Club Modal */}
        {editModalOpen && club && (
          <div
            className="fixed inset-0 z-50 bg-[#231915]/70 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Editar clube"
          >
            <form
              onSubmit={(e) => void handleSaveClubEdits(e)}
              className="w-full max-w-md rounded-2xl border-[3px] border-[#231915] bg-[#fdf9ef] overflow-hidden shadow-2xl dark:border-[#64766B] dark:bg-[#1E2621]"
            >
              <div className="px-4 py-3 bg-[#231915] text-[#fdf9ef] flex items-center justify-between">
                <h2 className="font-display font-bold text-base">
                  Editar Clube
                </h2>
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  aria-label="Fechar"
                  className="p-1 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
                <div>
                  <label className="block text-xs font-bold text-[#231915] mb-1 dark:text-[#F5EFE1]">
                    Nome do clube (2 a 50 caracteres)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={50}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border-2 border-[#231915]/30 bg-white text-sm text-[#231915] dark:border-[#8FA396]/35 dark:bg-[#232C27] dark:text-[#F5EFE1]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#231915] mb-1 dark:text-[#F5EFE1]">
                    Descrição (opcional, até 200 caracteres)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={200}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border-2 border-[#231915]/30 bg-white text-sm text-[#231915] dark:border-[#8FA396]/35 dark:bg-[#232C27] dark:text-[#F5EFE1]"
                  />
                </div>

                <div>
                  <p className="text-xs font-bold text-[#231915] mb-2 dark:text-[#F5EFE1]">
                    Visibilidade do clube
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setEditVisibility('public')}
                      className={`p-2.5 rounded-xl border-2 text-left flex items-center gap-2 cursor-pointer transition-all ${
                        editVisibility === 'public'
                          ? 'border-[#187a4e] bg-[#ecfdf5] dark:border-[#62D39A] dark:bg-[#163326]'
                          : 'border-[#231915]/20 bg-[#f9f1de] dark:border-[#8FA396]/25 dark:bg-[#212A25]'
                      }`}
                    >
                      <Globe className="w-4 h-4 text-[#187a4e] shrink-0 dark:text-[#62D39A]" />
                      <span className="text-[11px] font-bold text-[#231915] leading-tight dark:text-[#F5EFE1]">
                        Público (na busca)
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditVisibility('invite_only')}
                      className={`p-2.5 rounded-xl border-2 text-left flex items-center gap-2 cursor-pointer transition-all ${
                        editVisibility === 'invite_only'
                          ? 'border-[#1f56d6] bg-[#eff6ff]'
                          : 'border-[#231915]/20 bg-[#f9f1de] dark:border-[#8FA396]/25 dark:bg-[#212A25]'
                      }`}
                    >
                      <Lock className="w-4 h-4 text-[#1f56d6] shrink-0 dark:text-[#82B7FF]" />
                      <span className="text-[11px] font-bold text-[#231915] leading-tight dark:text-[#F5EFE1]">
                        Apenas convite
                      </span>
                    </button>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-bold text-[#231915] mb-2 dark:text-[#F5EFE1]">
                    Emblema do clube
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {CLUB_EMBLEM_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setEditEmblem(opt.id)}
                        className={`p-2 rounded-xl border-2 flex flex-col items-center gap-1.5 text-center cursor-pointer transition-all ${
                          editEmblem === opt.id
                            ? 'border-[#d63628] bg-[#f8d35c]/30 dark:border-[#FF8A7A]'
                            : 'border-[#231915]/20 bg-[#f9f1de] dark:border-[#8FA396]/25 dark:bg-[#212A25]'
                        }`}
                      >
                        <ClubEmblemBadge emblemId={opt.id} size="sm" />
                        <span className="text-[10px] font-bold text-[#231915] leading-tight dark:text-[#F5EFE1]">
                          {opt.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditModalOpen(false)}
                    className="flex-1 min-h-[44px] rounded-xl border-2 border-[#231915]/30 bg-[#f9f1de] text-xs font-bold text-[#231915] cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={
                      actionBusy !== null ||
                      sanitizeClubName(editName).length < 2
                    }
                    className="flex-1 min-h-[44px] board-button bg-[#187a4e] text-[#fdf9ef] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {actionBusy === 'edit_club' && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>Salvar alterações</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* Member Profile & Shared Shelf Modal */}
        {selectedMemberShelf && (() => {
          const isSelectedMe = selectedMemberShelf.uid === cloudUser.uid;
          const explorer = journeyRosterByUid.get(selectedMemberShelf.uid);
          const ranking = rankingsByUid[selectedMemberShelf.uid];
          const weeklyMins =
            ranking && ranking.weekKey === currentRankingWeekKey
              ? ranking.weeklyMinutes
              : 0;
          const streakDays =
            ranking && ranking.streakValidUntilMs > rankingNowMs
              ? ranking.currentStreak
              : isSelectedMe
              ? streakSummary?.currentStreak ?? 0
              : 0;
          const canLocate = Boolean(
            explorer?.canLocateOnBoard && explorer.tileIndex !== null
          );
          const territory =
            canLocate && explorer && explorer.tileIndex !== null
              ? getTerritoryForTile(explorer.tileIndex)
              : null;
          const tileLabel =
            canLocate && explorer && explorer.tileIndex !== null
              ? `${territory ? `${territory.shortName} · ` : ''}Casa ${
                  explorer.tileIndex
                }/${explorer.maxTiles}`
              : null;

          return (
            <ClubMemberShelfModal
              member={selectedMemberShelf}
              isCurrentUser={isSelectedMe}
              sharedBooks={sharedBooks}
              bookReactionsByBookId={resolvedBookReactionsByBookId}
              reactingBookKey={reactingBookKey}
              onToggleBookReaction={onToggleBookReaction}
              weeklyMinutes={weeklyMins}
              streakDays={streakDays}
              tileLabel={tileLabel}
              tileIndex={canLocate && explorer ? explorer.tileIndex : null}
              onLocateExplorerOnBoard={onLocateExplorerOnBoard}
              contributionStatus={
                memberContributionByUid[selectedMemberShelf.uid]
              }
              wasNudgedToday={Boolean(
                sentNudgedUidsToday[selectedMemberShelf.uid]
              )}
              isSendingNudge={sendingNudgeUid === selectedMemberShelf.uid}
              onSendClubNudge={onSendClubNudge}
              canRemoveMember={isFounder && !isSelectedMe}
              onRemoveMember={(member) => {
                setSelectedMemberShelfUid(null);
                setConfirmRemoveMember(member);
              }}
              onNavigateToLibrary={() => onNavigate('library')}
              onClose={() => setSelectedMemberShelfUid(null)}
            />
          );
        })()}

        {/* Confirm Remove Member Modal */}
        {confirmRemoveMember && (
          <div
            className="fixed inset-0 z-50 bg-[#231915]/70 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-2xl border-[3px] border-[#231915] bg-[#fdf9ef] p-5 space-y-4 dark:border-[#64766B] dark:bg-[#1E2621]">
              <h3 className="font-display text-lg font-bold text-[#231915] dark:text-[#F5EFE1]">
                Remover {confirmRemoveMember.nickname}?
              </h3>
              <p className="text-xs text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                Este participante perderá acesso imediatamente aos dados do
                clube, mas seu progresso pessoal de leitura não será alterado.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmRemoveMember(null)}
                  className="flex-1 min-h-[42px] rounded-xl border-2 border-[#231915]/30 bg-[#f9f1de] text-xs font-bold cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#212A25]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={actionBusy !== null}
                  onClick={() => void handleConfirmRemove()}
                  className="flex-1 min-h-[42px] rounded-xl border-2 border-[#231915] bg-[#d63628] text-[#fdf9ef] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 dark:border-[#64766B]"
                >
                  {actionBusy === `remove:${confirmRemoveMember.uid}` && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Confirmar remoção</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Confirm Voluntary Leave Modal */}
        {confirmLeaveOpen && club && (
          <div
            className="fixed inset-0 z-50 bg-[#231915]/70 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-2xl border-[3px] border-[#231915] bg-[#fdf9ef] p-5 space-y-4 dark:border-[#64766B] dark:bg-[#1E2621]">
              <h3 className="font-display text-lg font-bold text-[#231915] dark:text-[#F5EFE1]">
                Sair de "{club.name}"?
              </h3>
              <p className="text-xs text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                Você deixará de ver os participantes deste clube e ficará livre
                para criar ou entrar em outro. Seu progresso pessoal permanece
                salvo.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmLeaveOpen(false)}
                  className="flex-1 min-h-[42px] rounded-xl border-2 border-[#231915]/30 bg-[#f9f1de] text-xs font-bold cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#212A25]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={actionBusy !== null}
                  onClick={() => void handleConfirmLeave()}
                  className="flex-1 min-h-[42px] rounded-xl border-2 border-[#231915] bg-[#d63628] text-[#fdf9ef] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 dark:border-[#64766B]"
                >
                  {actionBusy === 'leave' && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Sair do clube</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Confirm Transfer Leadership Modal */}
        {confirmTransferOpen && club && (
          <div
            className="fixed inset-0 z-50 bg-[#231915]/70 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-2xl border-[3px] border-[#231915] bg-[#fdf9ef] p-5 space-y-4 dark:border-[#64766B] dark:bg-[#1E2621]">
              <h3 className="font-display text-lg font-bold text-[#231915] dark:text-[#F5EFE1]">
                Confirmar transferência de liderança?
              </h3>
              <p className="text-xs text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                <strong>
                  {otherMembers.find((m) => m.uid === transferTargetUid)
                    ?.nickname ?? 'O participante selecionado'}
                </strong>{' '}
                passará a ser o novo fundador de "{club.name}" e poderá
                gerenciar convites e membros. Você continuará no clube como
                participante comum.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmTransferOpen(false)}
                  className="flex-1 min-h-[42px] rounded-xl border-2 border-[#231915]/30 bg-[#f9f1de] text-xs font-bold cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#212A25]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={actionBusy !== null}
                  onClick={() => void handleConfirmTransferFounder()}
                  className="flex-1 min-h-[42px] rounded-xl border-2 border-[#231915] bg-[#1f56d6] text-[#fdf9ef] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 dark:border-[#64766B]"
                >
                  {actionBusy === 'transfer_founder' && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Confirmar</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Confirm Dissolve Club Modal */}
        {confirmDissolveOpen && club && (
          <div
            className="fixed inset-0 z-50 bg-[#231915]/70 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-2xl border-[3px] border-[#231915] bg-[#fdf9ef] p-5 space-y-4 dark:border-[#64766B] dark:bg-[#1E2621]">
              <h3 className="font-display text-lg font-bold text-[#7f1d1d] dark:text-[#FF8A7A]">
                Encerrar "{club.name}"?
              </h3>
              <p className="text-xs text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                Esta ação fecha o clube definitivamente para todos os{' '}
                {spotsUsed} participante(s) e revoga todos os convites. Para
                confirmar, digite <strong>ENCERRAR</strong> abaixo:
              </p>
              <input
                type="text"
                value={dissolveConfirmText}
                onChange={(e) => setDissolveConfirmText(e.target.value)}
                placeholder="Digite ENCERRAR"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border-2 border-[#231915]/30 bg-white text-sm font-bold uppercase dark:border-[#8FA396]/35 dark:bg-[#232C27]"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDissolveOpen(false)}
                  className="flex-1 min-h-[42px] rounded-xl border-2 border-[#231915]/30 bg-[#f9f1de] text-xs font-bold cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#212A25]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={
                    actionBusy !== null ||
                    dissolveConfirmText.trim().toUpperCase() !== 'ENCERRAR'
                  }
                  onClick={() => void handleConfirmDissolveClub()}
                  className="flex-1 min-h-[42px] rounded-xl border-2 border-[#231915] bg-[#d63628] text-[#fdf9ef] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 dark:border-[#64766B]"
                >
                  {actionBusy === 'dissolve' && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Encerrar clube</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Multi-Club Modal: Create / Discover / Join Another Club (Premium 1 próprio + 1 externo OR Creator) */}
        {canManageMultipleClubs && creatorAddModalMode && (
          <div
            className="fixed inset-0 z-50 bg-[#231915]/70 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Adicionar ou entrar em outro clube"
          >
            <div className="w-full max-w-lg rounded-2xl border-[3px] border-[#231915] bg-[#fdf9ef] overflow-hidden shadow-2xl dark:border-[#64766B] dark:bg-[#1E2621]">
              <div className="px-4 py-3 bg-[#231915] text-[#fdf9ef] flex items-center justify-between">
                <h2 className="font-display font-bold text-base">
                  Novo Clube ou Entrar em Outro
                </h2>
                <button
                  type="button"
                  onClick={() => setCreatorAddModalMode(null)}
                  aria-label="Fechar"
                  className="p-1 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-3 bg-[#ebdcb9]/60 border-b-2 border-[#231915]/15 p-1.5 gap-1.5 dark:bg-[#2B3630]/60 dark:border-[#8FA396]/25">
                <button
                  type="button"
                  onClick={() => setCreatorAddModalMode('create')}
                  className={`min-h-[38px] rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    creatorAddModalMode === 'create'
                      ? 'bg-[#231915] text-[#fdf9ef]'
                      : 'text-[#231915] hover:bg-[#fdf9ef]/70 dark:text-[#F5EFE1] dark:hover:bg-[#2B3630]'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Criar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCreatorAddModalMode('discover')}
                  className={`min-h-[38px] rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    creatorAddModalMode === 'discover'
                      ? 'bg-[#231915] text-[#fdf9ef]'
                      : 'text-[#231915] hover:bg-[#fdf9ef]/70 dark:text-[#F5EFE1] dark:hover:bg-[#2B3630]'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Abertos</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCreatorAddModalMode('join')}
                  className={`min-h-[38px] rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    creatorAddModalMode === 'join'
                      ? 'bg-[#231915] text-[#fdf9ef]'
                      : 'text-[#231915] hover:bg-[#fdf9ef]/70 dark:text-[#F5EFE1] dark:hover:bg-[#2B3630]'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Convite</span>
                </button>
              </div>

              <div className="max-h-[75vh] overflow-y-auto">
                {creatorAddModalMode === 'create' &&
                  (!clubSlotEligibility.canCreateOwnClub ? (
                    <div className="p-5 space-y-2 text-xs text-[#554238] dark:text-[#C9C0AE]">
                      <p className="font-bold text-[#231B15] dark:text-[#F5EFE1]">
                        Vaga de clube próprio já preenchida (1/1)
                      </p>
                      <p className="leading-relaxed">
                        No plano Premium você pode manter até <strong>1 clube próprio</strong> e participar de até <strong>1 clube externo</strong>. Use as abas <strong>Abertos</strong> ou <strong>Convite</strong> para entrar em um clube de outro usuário.
                      </p>
                    </div>
                  ) : (
                    renderCreateClubForm()
                  ))}
                {creatorAddModalMode === 'discover' &&
                  (!clubSlotEligibility.canJoinExternalClub ? (
                    <div className="p-5 space-y-2 text-xs text-[#554238] dark:text-[#C9C0AE]">
                      <p className="font-bold text-[#231B15] dark:text-[#F5EFE1]">
                        Vaga de clube externo já preenchida (1/1)
                      </p>
                      <p className="leading-relaxed">
                        No plano Premium você pode participar de até <strong>1 clube externo</strong> além de <strong>1 clube próprio</strong>. Use a aba <strong>Criar</strong> para fundar o seu próprio clube.
                      </p>
                    </div>
                  ) : (
                    renderDiscoverPublicClubsPanel()
                  ))}
                {creatorAddModalMode === 'join' &&
                  (!clubSlotEligibility.canJoinExternalClub ? (
                    <div className="p-5 space-y-2 text-xs text-[#554238] dark:text-[#C9C0AE]">
                      <p className="font-bold text-[#231B15] dark:text-[#F5EFE1]">
                        Vaga de clube externo já preenchida (1/1)
                      </p>
                      <p className="leading-relaxed">
                        No plano Premium você pode participar de até <strong>1 clube externo</strong> além de <strong>1 clube próprio</strong>. Para aceitar um novo convite, saia antes do clube externo atual.
                      </p>
                    </div>
                  ) : (
                    renderInviteJoinPanel()
                  ))}
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
    );
  }

  // ===========================================================================
  // RENDER 3: Signed In, NO Active Club (Overview / Create / Join / Pending)
  // ===========================================================================
  const isPendingApproval = membership?.status === 'pending' && Boolean(pendingClubId);

  return (
    <div className="min-h-full bg-[#FAF5E8] text-[#231B15] dark:bg-[#121714] dark:text-[#F5EFE1]">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6">
      {clubError && (
        <div className="p-3.5 rounded-xl border-2 border-[#d63628] bg-[#fef2f2] text-[#7f1d1d] text-xs font-semibold flex items-start justify-between gap-2 dark:border-[#FF8A7A] dark:bg-[#381B1B] dark:text-[#FF8A7A]">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#d63628] dark:text-[#FF8A7A]" />
            <span>{clubError}</span>
          </div>
          <button
            type="button"
            onClick={() => setClubError(null)}
            aria-label="Fechar aviso"
            className="p-0.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {rejectedClubNotice && !isPendingApproval && (
        <div className="p-3.5 rounded-xl border-2 border-[#e5a00d] bg-[#fef9c3] text-[#231915] text-xs font-semibold flex items-start justify-between gap-2 dark:text-[#F5EFE1]">
          <span>
            Sua solicitação para entrar em <strong>{rejectedClubNotice}</strong>{' '}
            não foi aprovada pelo fundador. Você pode criar seu próprio clube ou
            usar outro convite.
          </span>
          <button
            type="button"
            onClick={() => setRejectedClubNotice(null)}
            className="p-0.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pending Join Request Status Banner */}
      {isPendingApproval && (
        <section className="collectible-card rounded-2xl overflow-hidden parchment-surface">
          <div className="px-5 py-3.5 bg-[#e5a00d] text-[#231915] border-b-2 border-[#231915] flex items-center gap-2.5 dark:border-[#231B15]">
            <Clock className="w-5 h-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-wide">
                Solicitação pendente
              </p>
              <h2 className="font-display text-lg font-bold leading-tight break-words [text-wrap:balance]">
                {membership?.pendingClubName || 'Clube de Aventura'}
              </h2>
            </div>
          </div>

          <div className="p-4 space-y-3">
            <p className="text-xs sm:text-sm text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
              Seu pedido de entrada foi enviado! Assim que o fundador aprovar,
              você verá o clube e seus amigos automaticamente aqui — sem precisar
              recarregar a página.
            </p>
            {ownJoinRequest && (
              <p className="text-[11px] font-semibold text-[#554238] dark:text-[#C9C0AE]">
                Status atual:{' '}
                <strong className="text-[#231915] dark:text-[#F5EFE1]">
                  {ownJoinRequest.status === 'pending'
                    ? 'Aguardando aprovação do fundador'
                    : ownJoinRequest.status === 'rejected'
                    ? 'Recusado pelo fundador'
                    : 'Atualizando...'}
                </strong>
              </p>
            )}
            <button
              type="button"
              disabled={actionBusy !== null}
              onClick={() => void handleCancelPendingRequest()}
              className="min-h-[42px] px-4 py-2 rounded-xl border-2 border-[#231915]/30 bg-[#f9f1de] text-xs font-bold text-[#7f1d1d] flex items-center gap-1.5 cursor-pointer disabled:opacity-50 dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#FF8A7A]"
            >
              {actionBusy === 'cancel_request' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <X className="w-3.5 h-3.5" />
              )}
              <span>Cancelar solicitação</span>
            </button>
          </div>
        </section>
      )}

      {/* Main No-Club Card */}
      <section className="collectible-card rounded-2xl overflow-hidden bg-[#FAF5E8] dark:bg-[#1B221E]">
        <div className="px-5 py-4 bg-[#145338] text-[#FAF5E8] border-b-2 border-[#231B15] flex items-center gap-3 dark:border-[#64766B]">
          <div className="w-11 h-11 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] flex items-center justify-center shadow-[0_3px_0_#231B15] shrink-0 dark:border-[#231B15] dark:shadow-[0_3px_0_#080B09]">
            <Users className="w-5 h-5 shrink-0" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#F5CE52]">
              Grupos de leitura · Até {CLUB_MAX_MEMBERS} amigos
            </p>
            <h1 className="font-display text-2xl font-bold leading-tight break-words [text-wrap:balance]">
              Clubes de Aventura
            </h1>
          </div>
        </div>

        {activeClubSection === 'rhythm' ? (
          renderSoloRhythmPanel()
        ) : (
          <>
            {/* Contextual back header when inside Create / Discover / Join subviews */}
            {entryMode !== 'overview' && (
              <div
                data-testid="club-entry-subview-header"
                className="flex items-center justify-between gap-2 bg-[#F2EBD9] border-b-2 border-[#231B15]/15 px-3.5 py-2.5 dark:bg-[#212A25] dark:border-[#8FA396]/25"
              >
                <button
                  type="button"
                  data-testid="club-entry-back-button"
                  onClick={() => setEntryMode('overview')}
                  className="min-h-[40px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer bg-[#FAF5E8] text-[#231B15] border-2 border-[#231B15]/25 hover:border-[#231B15] transition-colors whitespace-nowrap dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:border-[#8FA396]/35"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span>Voltar</span>
                </button>
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#231B15]/75 truncate">
                  {entryMode === 'create'
                    ? 'Criar Clube'
                    : entryMode === 'discover'
                      ? 'Explorar abertos'
                      : 'Com convite'}
                </span>
              </div>
            )}

            {/* Overview Welcome */}
            {entryMode === 'overview' && (
              <div data-testid="club-no-club-overview" className="p-5 space-y-5">
                <div className="flex items-center justify-center -space-x-2 py-1">
                  {PAWNS.map((pawn) => (
                    <PawnAvatar key={pawn.id} pawnId={pawn.id} size="md" />
                  ))}
                </div>

                <div className="text-center space-y-1.5">
                  <h2 className="font-display text-lg font-bold text-[#231B15] dark:text-[#F5EFE1]">
                    Sua mesa de leitura com amigos
                  </h2>
                  <p className="text-sm text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                    Crie um clube de até {CLUB_MAX_MEMBERS} jogadores (aberto na
                    busca ou privado por convite), explore clubes públicos ou cole
                    um link de convite recebido.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEntryMode('create')}
                    className="min-h-[48px] board-button bg-[#145338] text-[#FAF5E8] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Criar Clube</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryMode('discover')}
                    className="min-h-[48px] board-button bg-[#FAF5E8] text-[#231B15] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                  >
                    <Globe className="w-4 h-4 shrink-0" />
                    <span>Explorar abertos</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryMode('join')}
                    className="min-h-[48px] board-button bg-[#F5CE52] text-[#231B15] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4 shrink-0" />
                    <span>Com convite</span>
                  </button>
                </div>

                <div className="p-3 rounded-xl border border-[#231B15]/20 bg-[#F2EBD9] flex items-start gap-2.5 text-xs text-[#554238] dark:border-[#8FA396]/25 dark:bg-[#212A25] dark:text-[#C9C0AE]">
                  <Shield className="w-4 h-4 text-[#145338] shrink-0 mt-0.5 dark:text-[#62D39A]" />
                  <span>
                    Seu e-mail, livros não compartilhados e recompensas pessoais
                    continuam privados. Clubes privados só aceitam entrada por
                    convite e aprovação do fundador.
                  </span>
                </div>
              </div>
            )}

            {/* Create Club Form */}
            {entryMode === 'create' && renderCreateClubForm()}

            {/* Discover Open Public Clubs */}
            {entryMode === 'discover' && renderDiscoverPublicClubsPanel()}

            {/* Join With Invite Form */}
            {entryMode === 'join' && renderInviteJoinPanel()}
          </>
        )}
      </section>
      </div>
    </div>
  );
};
