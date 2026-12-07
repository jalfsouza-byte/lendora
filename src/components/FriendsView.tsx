import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Heart,
  Library,
  Link2,
  Loader2,
  MapPin,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { getTerritoryForTile } from '@/src/config/boardConfig';
import type { CloudAuthUser, PawnId } from '@/src/types/game';
import type {
  FriendBookReaction,
  FriendPrivacySettings,
  FriendRequest,
  FriendSearchResult,
  FriendSharedBook,
  FriendSharedProgress,
  FriendSummaryItem,
  Friendship,
  ReaderDirectoryEntry,
  SocialReaction,
} from '@/src/types/friends';
import {
  acceptFriendRequest,
  buildFriendInviteLink,
  cancelFriendRequest,
  extractFriendCodeFromInput,
  fetchFriendsSocialReactions,
  FRIEND_SEARCH_MIN_CHARS,
  generateDeterministicFriendCode,
  getCounterpartFromFriendship,
  lookupReaderByFriendCode,
  normalizeNicknameForSearch,
  rejectFriendRequest,
  removeFriendship,
  resolveFriendRelationStatus,
  searchReadersByNickname,
  sendFriendRequest,
  toggleFriendBookReaction,
  toggleSocialFeedReaction,
} from '@/src/firebase/friendsService';
import { PawnAvatar } from '@/src/components/IllustratedIcons';
import { FriendShelfModal } from '@/src/components/friends/FriendShelfModal';
import {
  formatRelativeFeedTime,
  formatShortReactionTargetTitle,
  FriendFeedCard,
  type FriendFeedEvent,
  type FriendFeedReactor,
} from '@/src/components/friends/FriendFeedCard';

interface FriendsViewProps {
  cloudUser: CloudAuthUser | null;
  playerNickname: string;
  playerPawnId: PawnId;
  playerColorHex?: string | null;
  sharedBooksCount: number;
  directoryEntry: ReaderDirectoryEntry | null;
  privacySettings: FriendPrivacySettings;
  friendRequests: FriendRequest[];
  friendships: Friendship[];
  friendsProgressByUid: Record<string, FriendSharedProgress>;
  /** Real-time reactions received by the signed-in user from friends and club members */
  ownSocialReactions?: SocialReaction[];
  /** Filtered list of received reactions not yet marked as seen (used for the notification box) */
  unreadSocialReactions?: SocialReaction[];
  /** Count of received reactions newer than the user's last seen timestamp */
  unreadSocialReactionsCount?: number;
  /** Current user's own board milestone summary (shown in feed when friends react to it) */
  ownTrailSummary?: {
    currentTile: number;
    lapsCompleted: number;
    totalSteps: number;
    updatedAt: string;
  } | null;
  /** Optional already-loaded friend shared books to enrich the activity feed without extra reads */
  recentFriendBooks?: FriendSharedBook[];
  /** Optional already-loaded friend book reactions (keyed by `${ownerUid}:${bookId}` or `bookId`) */
  recentFriendReactionsByBookId?: Record<string, FriendBookReaction[]>;
  /** Optional already-loaded friend social reactions (used in tests or SSR previews) */
  initialFriendsSocialReactions?: SocialReaction[];
  /** Optional initial liked feed event IDs (used in tests or SSR previews) */
  initialLikedFeedEventIds?: string[];
  /** Optional reference timestamp for deterministic relative time formatting in tests */
  feedNowMs?: number;
  /** Optional initial active tab (defaults to 'feed') */
  initialViewTab?: FriendsViewTab;
  /** Optional initial expanded state for the Meus amigos section (defaults to true) */
  initialFriendsListExpanded?: boolean;
  initialFriendCode?: string | null;
  onClearInitialFriendCode?: () => void;
  onMarkReactionsSeen?: () => void;
  onDismissReaction?: (reactionId: string) => void;
  onOpenBookFromReaction?: (bookId: string) => void;
  onUpdatePrivacySettings: (next: FriendPrivacySettings) => Promise<void>;
  onSignInGoogle: () => void;
  onViewFriendOnBoard: (tileIndex: number) => void;
  onOpenLibrary: () => void;
  onOpenClubs: () => void;
  onToast?: (message: string) => void;
}

type ActiveToolPanel = 'none' | 'search' | 'privacy';
type FriendsViewTab = 'feed' | 'friends';

const OUTGOING_PREVIEW_LIMIT = 2;
const FEED_LIKES_STORAGE_PREFIX = 'lendora_friend_feed_likes_v1:';

function loadStoredFeedLikes(uid: string | null): Record<string, boolean> {
  if (!uid || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(`${FEED_LIKES_STORAGE_PREFIX}${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const next: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'boolean') next[k] = v;
    }
    return next;
  } catch {
    return {};
  }
}

function persistStoredFeedLikes(
  uid: string | null,
  likes: Record<string, boolean>
): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${FEED_LIKES_STORAGE_PREFIX}${uid}`,
      JSON.stringify(likes)
    );
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export const FriendsView: React.FC<FriendsViewProps> = ({
  cloudUser,
  playerNickname,
  playerPawnId,
  playerColorHex = null,
  sharedBooksCount,
  directoryEntry,
  privacySettings,
  friendRequests,
  friendships,
  friendsProgressByUid,
  ownSocialReactions = [],
  unreadSocialReactions,
  unreadSocialReactionsCount = 0,
  ownTrailSummary = null,
  recentFriendBooks = [],
  recentFriendReactionsByBookId = {},
  initialFriendsSocialReactions = [],
  initialLikedFeedEventIds = [],
  feedNowMs,
  initialViewTab = 'feed',
  initialFriendsListExpanded = true,
  initialFriendCode = null,
  onClearInitialFriendCode,
  onMarkReactionsSeen,
  onDismissReaction,
  onOpenBookFromReaction,
  onUpdatePrivacySettings,
  onSignInGoogle,
  onViewFriendOnBoard,
  onOpenLibrary,
  onOpenClubs,
  onToast,
}) => {
  const [searchInput, setSearchInput] = useState(initialFriendCode ?? '');
  const [searchResults, setSearchResults] = useState<FriendSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [activeToolPanel, setActiveToolPanel] = useState<ActiveToolPanel>(
    initialFriendCode ? 'search' : 'none'
  );
  const [activeViewTab, setActiveViewTab] =
    useState<FriendsViewTab>(initialViewTab);
  const [copiedMode, setCopiedMode] = useState<'code' | 'link' | null>(null);
  const [selectedFriendUid, setSelectedFriendUid] = useState<string | null>(
    null
  );
  const [outgoingExpanded, setOutgoingExpanded] = useState(false);
  const [friendsListExpanded, setFriendsListExpanded] = useState(
    initialFriendsListExpanded
  );
  const [receivedReactionsExpanded, setReceivedReactionsExpanded] =
    useState(true);
  const [showAllReceivedReactions, setShowAllReceivedReactions] =
    useState(false);
  const [friendsSocialReactions, setFriendsSocialReactions] = useState<
    SocialReaction[]
  >(initialFriendsSocialReactions);
  const [cachedBooksByFriend, setCachedBooksByFriend] = useState<
    Record<string, FriendSharedBook[]>
  >({});
  const [cachedReactionsByBookKey, setCachedReactionsByBookKey] = useState<
    Record<string, FriendBookReaction[]>
  >({});
  const [localFeedLikes, setLocalFeedLikes] = useState<Record<string, boolean>>(
    () => {
      const initial: Record<string, boolean> = {};
      for (const id of initialLikedFeedEventIds) {
        initial[id] = true;
      }
      return initial;
    }
  );

  const showSearchPanel = activeToolPanel === 'search';
  const showPrivacyPanel = activeToolPanel === 'privacy';

  const currentUid = cloudUser?.uid ?? null;
  const isVerifiedSignedIn = Boolean(
    cloudUser && cloudUser.emailVerified === true
  );

  const ownFriendCode = useMemo(() => {
    if (directoryEntry?.friendCode) return directoryEntry.friendCode;
    if (currentUid) return generateDeterministicFriendCode(currentUid);
    return null;
  }, [directoryEntry?.friendCode, currentUid]);

  const visibleReactionNotifications = useMemo(() => {
    if (unreadSocialReactions !== undefined) {
      return unreadSocialReactions;
    }
    if (unreadSocialReactionsCount <= 0) return [];
    return ownSocialReactions;
  }, [unreadSocialReactions, unreadSocialReactionsCount, ownSocialReactions]);

  const effectiveUnreadReactionsCount =
    unreadSocialReactions !== undefined
      ? unreadSocialReactions.length
      : unreadSocialReactionsCount;

  const incomingRequests = useMemo(() => {
    if (!currentUid) return [];
    return friendRequests.filter(
      (req) => req.status === 'pending' && req.recipientUid === currentUid
    );
  }, [friendRequests, currentUid]);

  const outgoingRequests = useMemo(() => {
    if (!currentUid) return [];
    return friendRequests.filter(
      (req) => req.status === 'pending' && req.senderUid === currentUid
    );
  }, [friendRequests, currentUid]);

  const friendsList: FriendSummaryItem[] = useMemo(() => {
    if (!currentUid) return [];
    return friendships.map((friendship) => {
      const other = getCounterpartFromFriendship(friendship, currentUid);
      const sharedProgress = friendsProgressByUid[other.friendUid] ?? null;
      return {
        pairId: friendship.id,
        friendUid: other.friendUid,
        nickname: sharedProgress?.nickname ?? other.nickname,
        pawnId: sharedProgress?.pawnId ?? other.pawnId,
        connectedAt: friendship.createdAt,
        sharedProgress,
      };
    });
  }, [friendships, currentUid, friendsProgressByUid]);

  const selectedFriend = useMemo(
    () => friendsList.find((item) => item.friendUid === selectedFriendUid) ?? null,
    [friendsList, selectedFriendUid]
  );

  const friendUidsKey = useMemo(
    () =>
      friendsList
        .map((f) => f.friendUid)
        .sort()
        .join(','),
    [friendsList]
  );

  useEffect(() => {
    if (!currentUid) return;
    const stored = loadStoredFeedLikes(currentUid);
    if (Object.keys(stored).length > 0) {
      setLocalFeedLikes((prev) => ({ ...stored, ...prev }));
    }
  }, [currentUid]);

  // Fetch accepted friends' recent socialReactions on-demand (bounded getDocs, Spark-safe)
  // so persisted feed likes and co-reactors stay in sync across devices & sessions.
  useEffect(() => {
    if (!isVerifiedSignedIn || !friendUidsKey) return;
    const uids = friendUidsKey.split(',').filter(Boolean);
    if (uids.length === 0) return;
    let cancelled = false;
    fetchFriendsSocialReactions(uids)
      .then((items) => {
        if (!cancelled) setFriendsSocialReactions(items);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isVerifiedSignedIn, friendUidsKey]);

  const handleFriendBooksLoaded = useCallback(
    (
      friendUid: string,
      loadedBooks: FriendSharedBook[],
      loadedReactionsByBookId?: Record<string, FriendBookReaction[]>
    ) => {
      setCachedBooksByFriend((prev) => ({
        ...prev,
        [friendUid]: loadedBooks,
      }));
      if (loadedReactionsByBookId) {
        setCachedReactionsByBookKey((prev) => {
          const next = { ...prev };
          for (const [bookId, reactions] of Object.entries(
            loadedReactionsByBookId
          )) {
            next[`${friendUid}:${bookId}`] = reactions;
          }
          return next;
        });
      }
    },
    []
  );

  // Build chronological Friends Activity Feed purely from already-loaded opt-in data (zero extra Firestore reads)
  const activityFeed: FriendFeedEvent[] = useMemo(() => {
    const events: FriendFeedEvent[] = [];
    const connectedFriendUids = new Set(friendsList.map((f) => f.friendUid));

    // 1. Trail progress milestones (strictly opt-in shareBoardPosition === true)
    for (const friend of friendsList) {
      const progress = friend.sharedProgress;
      if (progress?.shareBoardPosition) {
        const territory = getTerritoryForTile(progress.currentTile);
        const stepDetail =
          progress.lapsCompleted > 0
            ? `${progress.lapsCompleted} ${progress.lapsCompleted === 1 ? 'volta' : 'voltas'} · ${progress.totalSteps} passos`
            : `${progress.totalSteps} passos na jornada`;
        events.push({
          id: `trail:${friend.friendUid}`,
          kind: 'trail',
          actorUid: friend.friendUid,
          actorNickname: friend.nickname,
          actorPawnId: friend.pawnId,
          headline: `Avançou para a Casa ${progress.currentTile} (${territory.name}).`,
          detail: stepDetail,
          timestamp: progress.updatedAt || friend.connectedAt,
          tileIndex: progress.currentTile,
          canOpenShelf: true,
        });
      }

      // 2. Friendship connection milestones
      if (friend.connectedAt) {
        events.push({
          id: `connection:${friend.pairId}`,
          kind: 'connection',
          actorUid: friend.friendUid,
          actorNickname: friend.nickname,
          actorPawnId: friend.pawnId,
          headline: 'Conectou-se com você no Lendora.',
          detail: 'Estante compartilhada disponível',
          timestamp: friend.connectedAt,
          canOpenShelf: true,
        });
      }
    }

    // 3. Opt-in shared book reading updates (from preloaded prop or session-visited friend shelves)
    const combinedBooks: FriendSharedBook[] = [
      ...recentFriendBooks,
      ...Object.values(cachedBooksByFriend).flat(),
    ];
    const seenBookIds = new Set<string>();
    for (const book of combinedBooks) {
      if (!connectedFriendUids.has(book.ownerUid)) continue;
      const key = `${book.ownerUid}:${book.id}`;
      if (seenBookIds.has(key)) continue;
      seenBookIds.add(key);

      const actionLabel =
        book.status === 'completed'
          ? `Concluiu "${book.title}".`
          : book.status === 'reading'
            ? `Está lendo "${book.title}".`
            : `Compartilhou "${book.title}" com amigos e clubes.`;
      const detailParts: string[] = [];
      if (book.status === 'reading' && book.progressPercent > 0) {
        detailParts.push(`${book.progressPercent}% lido`);
      } else if (book.status === 'completed' && book.rating) {
        detailParts.push(`Nota ${book.rating}/5`);
      }
      if (book.author) detailParts.push(book.author);

      events.push({
        id: `book:${key}`,
        kind: 'book',
        actorUid: book.ownerUid,
        actorNickname: book.ownerNickname,
        actorPawnId: book.ownerPawnId,
        headline: actionLabel,
        detail: detailParts.join(' · ') || 'Estante compartilhada',
        timestamp: book.updatedAt,
        canOpenShelf: true,
        bookId: book.id,
        bookStatus: book.status,
        bookCoverUrl: book.coverUrl,
        bookTitle: book.title,
      });
    }

    // 4. Current user's own milestones that have received reactions from friends
    if (currentUid && ownSocialReactions.length > 0) {
      const ownFeedReactionsByEventId = new Map<string, SocialReaction[]>();
      for (const reaction of ownSocialReactions) {
        if (reaction.targetType !== 'feed_activity') continue;
        const list = ownFeedReactionsByEventId.get(reaction.targetId) ?? [];
        list.push(reaction);
        ownFeedReactionsByEventId.set(reaction.targetId, list);
      }

      for (const [eventId, list] of ownFeedReactionsByEventId.entries()) {
        if (list.length === 0) continue;
        const latest = list[0];
        if (eventId === `trail:${currentUid}` && ownTrailSummary) {
          const territory = getTerritoryForTile(ownTrailSummary.currentTile);
          const stepDetail =
            ownTrailSummary.lapsCompleted > 0
              ? `${ownTrailSummary.lapsCompleted} ${ownTrailSummary.lapsCompleted === 1 ? 'volta' : 'voltas'} · ${ownTrailSummary.totalSteps} passos`
              : `${ownTrailSummary.totalSteps} passos na jornada`;
          events.push({
            id: eventId,
            kind: 'trail',
            actorUid: currentUid,
            actorNickname: playerNickname,
            actorPawnId: playerPawnId,
            headline: `Avançou para a Casa ${ownTrailSummary.currentTile} (${territory.name}).`,
            detail: stepDetail,
            timestamp: latest.createdAt || ownTrailSummary.updatedAt,
            tileIndex: ownTrailSummary.currentTile,
            canOpenShelf: false,
            isOwnEvent: true,
            hasNewReactions: effectiveUnreadReactionsCount > 0,
          });
        } else {
          const kind: FriendFeedEvent['kind'] = eventId.startsWith('trail:')
            ? 'trail'
            : eventId.startsWith('book:')
              ? 'book'
              : 'connection';
          events.push({
            id: eventId,
            kind,
            actorUid: currentUid,
            actorNickname: playerNickname,
            actorPawnId: playerPawnId,
            headline: latest.targetTitle,
            detail: 'Sua atividade no Feed de Amigos',
            timestamp: latest.createdAt,
            tileIndex: kind === 'trail' ? ownTrailSummary?.currentTile : undefined,
            canOpenShelf: false,
            isOwnEvent: true,
            hasNewReactions: effectiveUnreadReactionsCount > 0,
          });
        }
      }
    }

    // 5. Incoming friend invites
    for (const req of incomingRequests) {
      events.push({
        id: `invite:${req.id}`,
        kind: 'invite',
        actorUid: req.senderUid,
        actorNickname: req.senderNickname,
        actorPawnId: req.senderPawnId,
        headline: 'Enviou um convite de amizade para você.',
        detail: 'Responda na lista de convites acima',
        timestamp: req.updatedAt || req.createdAt,
        canOpenShelf: false,
      });
    }

    events.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
    return events;
  }, [
    friendsList,
    recentFriendBooks,
    cachedBooksByFriend,
    incomingRequests,
    currentUid,
    ownSocialReactions,
    ownTrailSummary,
    playerNickname,
    playerPawnId,
    effectiveUnreadReactionsCount,
  ]);

  const socialReactionsByEventKey = useMemo(() => {
    const map = new Map<string, SocialReaction[]>();
    const combined = [...ownSocialReactions, ...friendsSocialReactions];
    for (const r of combined) {
      const key =
        r.targetType === 'feed_activity'
          ? `${r.targetUid}::${r.targetId}`
          : r.targetType === 'friend_book'
            ? `${r.targetUid}::book:${r.targetUid}:${r.targetId}`
            : null;
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(r);
      map.set(key, list);
    }
    return map;
  }, [ownSocialReactions, friendsSocialReactions]);

  const resolveFeedEventReactions = useCallback(
    (event: FriendFeedEvent): { reactors: FriendFeedReactor[]; likedByMe: boolean } => {
      const baseReactors: FriendFeedReactor[] = [];
      const seenUids = new Set<string>();

      const pushReactor = (reactor: FriendFeedReactor) => {
        if (seenUids.has(reactor.uid)) return;
        seenUids.add(reactor.uid);
        baseReactors.push(reactor);
      };

      // 1. Persisted socialReactions (both received by current user and fetched for friends)
      const persistedList =
        socialReactionsByEventKey.get(`${event.actorUid}::${event.id}`) ?? [];
      for (const reaction of persistedList) {
        if (
          reaction.targetType === 'friend_book' &&
          reaction.reactionType !== 'loved'
        ) {
          continue;
        }
        pushReactor({
          uid: reaction.reactorUid,
          nickname: reaction.reactorNickname,
          pawnId: reaction.reactorPawnId,
          colorHex: reaction.reactorColorHex,
        });
      }

      // 2. Book-specific subcollection reactions already cached in memory
      if (event.kind === 'book' && event.bookId) {
        const key = `${event.actorUid}:${event.bookId}`;
        const rawReactions = [
          ...(recentFriendReactionsByBookId[key] ?? []),
          ...(recentFriendReactionsByBookId[event.bookId] ?? []),
          ...(cachedReactionsByBookKey[key] ?? []),
        ];
        for (const reaction of rawReactions) {
          if (reaction.reactionType !== 'loved') continue;
          pushReactor({
            uid: reaction.reactorUid,
            nickname: reaction.reactorNickname,
            pawnId: reaction.reactorPawnId,
          });
        }
      }

      const isOwnEvent = Boolean(
        event.isOwnEvent || (currentUid && event.actorUid === currentUid)
      );
      if (isOwnEvent) {
        return { reactors: baseReactors, likedByMe: false };
      }

      const hasExplicitToggle = Object.prototype.hasOwnProperty.call(
        localFeedLikes,
        event.id
      );
      const baseLikedByMe = currentUid
        ? baseReactors.some((r) => r.uid === currentUid)
        : false;
      const likedByMe = hasExplicitToggle
        ? Boolean(localFeedLikes[event.id])
        : baseLikedByMe;

      const others = currentUid
        ? baseReactors.filter((r) => r.uid !== currentUid)
        : baseReactors;

      const reactors: FriendFeedReactor[] =
        likedByMe && currentUid
          ? [
              {
                uid: currentUid,
                nickname: playerNickname,
                pawnId: playerPawnId,
                colorHex: playerColorHex,
              },
              ...others,
            ]
          : others;

      return { reactors, likedByMe };
    },
    [
      socialReactionsByEventKey,
      recentFriendReactionsByBookId,
      cachedReactionsByBookKey,
      localFeedLikes,
      currentUid,
      playerNickname,
      playerPawnId,
      playerColorHex,
    ]
  );

  const handleToggleFeedLike = useCallback(
    (event: FriendFeedEvent) => {
      if (!currentUid) return;
      if (event.isOwnEvent || event.actorUid === currentUid) return;
      const { likedByMe } = resolveFeedEventReactions(event);
      const nextLiked = !likedByMe;

      setLocalFeedLikes((prev) => {
        const updated = { ...prev, [event.id]: nextLiked };
        persistStoredFeedLikes(currentUid, updated);
        return updated;
      });

      if (!isVerifiedSignedIn) return;

      if (event.kind === 'book' && event.bookId) {
        toggleFriendBookReaction({
          bookOwnerUid: event.actorUid,
          bookId: event.bookId,
          bookTitle: event.bookTitle ?? event.headline,
          reactorUid: currentUid,
          reactorNickname: playerNickname,
          reactorPawnId: playerPawnId,
          reactorColorHex: playerColorHex,
          reactionType: 'loved',
          currentlyActive: likedByMe,
        }).catch(() => {
          // Keep optimistic local reaction state if network/offline prevents sync
        });
        return;
      }

      toggleSocialFeedReaction({
        targetUid: event.actorUid,
        eventId: event.id,
        eventTitle: event.headline,
        reactorUid: currentUid,
        reactorNickname: playerNickname,
        reactorPawnId: playerPawnId,
        reactorColorHex: playerColorHex,
        currentlyActive: likedByMe,
      })
        .then((res) => {
          setFriendsSocialReactions((prev) => {
            const withoutMine = prev.filter(
              (r) =>
                !(
                  r.targetUid === event.actorUid &&
                  r.targetType === 'feed_activity' &&
                  r.targetId === event.id &&
                  r.reactorUid === currentUid
                )
            );
            return res.active && res.reaction
              ? [res.reaction, ...withoutMine]
              : withoutMine;
          });
        })
        .catch(() => {
          // Keep optimistic local state if offline
        });
    },
    [
      currentUid,
      isVerifiedSignedIn,
      playerNickname,
      playerPawnId,
      playerColorHex,
      resolveFeedEventReactions,
    ]
  );

  const visibleOutgoingRequests = outgoingExpanded
    ? outgoingRequests
    : outgoingRequests.slice(0, OUTGOING_PREVIEW_LIMIT);

  const hiddenOutgoingCount = Math.max(
    0,
    outgoingRequests.length - OUTGOING_PREVIEW_LIMIT
  );

  // Refresh relation status dynamically on already-fetched search results
  const enrichedSearchResults: FriendSearchResult[] = useMemo(() => {
    if (!currentUid) return [];
    return searchResults.map((item) => ({
      ...item,
      relationStatus: resolveFriendRelationStatus({
        currentUid,
        targetUid: item.uid,
        friendships,
        requests: friendRequests,
      }),
    }));
  }, [searchResults, currentUid, friendships, friendRequests]);

  // Handle incoming ?friendCode=... deep-link automatically once signed in
  useEffect(() => {
    if (!initialFriendCode || !isVerifiedSignedIn || !currentUid) return;
    let cancelled = false;
    setActiveToolPanel('search');
    setSearchInput(initialFriendCode);
    setSearching(true);
    setSearchNotice(null);

    lookupReaderByFriendCode(initialFriendCode)
      .then((found) => {
        if (cancelled) return;
        setHasSearched(true);
        if (!found) {
          setSearchResults([]);
          setSearchNotice('Código de amigo não encontrado.');
        } else if (found.uid === currentUid) {
          setSearchResults([]);
          setSearchNotice('Este é o seu próprio código de amigo.');
        } else {
          setSearchResults([
            {
              uid: found.uid,
              nickname: found.nickname,
              pawnId: found.pawnId,
              relationStatus: resolveFriendRelationStatus({
                currentUid,
                targetUid: found.uid,
                friendships,
                requests: friendRequests,
              }),
              matchedBy: 'friend_code',
            },
          ]);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSearchNotice('Não foi possível consultar esse código agora.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setSearching(false);
          onClearInitialFriendCode?.();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    initialFriendCode,
    isVerifiedSignedIn,
    currentUid,
    friendships,
    friendRequests,
    onClearInitialFriendCode,
  ]);

  const handleCopy = async (mode: 'code' | 'link') => {
    if (!ownFriendCode) return;
    const text =
      mode === 'code' ? ownFriendCode : buildFriendInviteLink(ownFriendCode);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      onToast?.(
        mode === 'code'
          ? 'Código de amigo copiado!'
          : 'Link de convite de amizade copiado!'
      );
      window.setTimeout(() => setCopiedMode(null), 2200);
    } catch {
      onToast?.(
        mode === 'code'
          ? `Seu código: ${ownFriendCode}`
          : 'Copie o código abaixo para convidar amigos.'
      );
    }
  };

  const handleSearchSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!currentUid || !isVerifiedSignedIn) return;

    const raw = searchInput.trim();
    setSearchNotice(null);

    // 1. Direct Friend Code or Invite URL lookup (single getDoc read)
    const extractedCode = extractFriendCodeFromInput(raw);
    if (extractedCode) {
      setSearching(true);
      try {
        const found = await lookupReaderByFriendCode(extractedCode);
        setHasSearched(true);
        if (!found) {
          setSearchResults([]);
          setSearchNotice('Nenhum leitor encontrado com esse código.');
        } else if (found.uid === currentUid) {
          setSearchResults([]);
          setSearchNotice('Este é o seu próprio código de amigo.');
        } else {
          setSearchResults([
            {
              uid: found.uid,
              nickname: found.nickname,
              pawnId: found.pawnId,
              relationStatus: resolveFriendRelationStatus({
                currentUid,
                targetUid: found.uid,
                friendships,
                requests: friendRequests,
              }),
              matchedBy: 'friend_code',
            },
          ]);
        }
      } catch {
        setSearchNotice('Não foi possível consultar o código agora.');
      } finally {
        setSearching(false);
      }
      return;
    }

    // 2. Prefix Nickname Search (Spark-safe: min 2 chars, limit 8, only on submit)
    const normalized = normalizeNicknameForSearch(raw);
    if (normalized.length < FRIEND_SEARCH_MIN_CHARS) {
      setHasSearched(false);
      setSearchResults([]);
      setSearchNotice(
        `Digite pelo menos ${FRIEND_SEARCH_MIN_CHARS} letras do apelido ou cole um código de amigo.`
      );
      return;
    }

    setSearching(true);
    try {
      const matches = await searchReadersByNickname({
        queryText: raw,
        currentUid,
      });
      setHasSearched(true);
      setSearchResults(
        matches.map((entry) => ({
          uid: entry.uid,
          nickname: entry.nickname,
          pawnId: entry.pawnId,
          relationStatus: resolveFriendRelationStatus({
            currentUid,
            targetUid: entry.uid,
            friendships,
            requests: friendRequests,
          }),
          matchedBy: 'search',
        }))
      );
      if (matches.length === 0) {
        setSearchNotice(
          'Nenhum leitor visível encontrado com esse começo de apelido. Você também pode pedir o código de amigo.'
        );
      }
    } catch {
      setSearchNotice('Não foi possível concluir a busca agora. Tente novamente.');
    } finally {
      setSearching(false);
    }
  };

  const handleSendRequest = async (target: FriendSearchResult) => {
    if (!currentUid || busyActionId) return;
    setBusyActionId(`send:${target.uid}`);
    try {
      const res = await sendFriendRequest({
        senderUid: currentUid,
        senderNickname: playerNickname,
        senderPawnId: playerPawnId,
        recipientUid: target.uid,
        recipientNickname: target.nickname,
        recipientPawnId: target.pawnId,
      });
      if (res.status === 'sent') {
        onToast?.(`Convite de amizade enviado para ${target.nickname}!`);
      } else if (res.status === 'already_friends') {
        onToast?.(`Vocês já são amigos.`);
      } else if (res.status === 'already_pending') {
        onToast?.(`Já existe um convite pendente entre vocês.`);
      }
    } catch {
      onToast?.('Não foi possível enviar o convite agora.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleAcceptRequest = async (request: FriendRequest) => {
    if (!currentUid || busyActionId) return;
    setBusyActionId(`accept:${request.id}`);
    try {
      await acceptFriendRequest({
        request,
        currentUid,
        currentNickname: playerNickname,
        currentPawnId: playerPawnId,
      });
      onToast?.(`Você e ${request.senderNickname} agora são amigos!`);
    } catch {
      onToast?.('Não foi possível aceitar o convite agora.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRejectRequest = async (request: FriendRequest) => {
    if (!currentUid || busyActionId) return;
    setBusyActionId(`reject:${request.id}`);
    try {
      await rejectFriendRequest({ pairId: request.id, currentUid });
      onToast?.('Convite recusado.');
    } catch {
      onToast?.('Não foi possível recusar o convite agora.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleCancelRequest = async (request: FriendRequest) => {
    if (!currentUid || busyActionId) return;
    setBusyActionId(`cancel:${request.id}`);
    try {
      await cancelFriendRequest({ pairId: request.id, currentUid });
      onToast?.('Convite cancelado.');
    } catch {
      onToast?.('Não foi possível cancelar o convite agora.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRemoveFriend = async (pairId: string, friendNickname: string) => {
    if (!currentUid) return;
    await removeFriendship({ pairId, currentUid });
    onToast?.(`${friendNickname} foi removido da sua lista de amigos.`);
  };

  const togglePanel = (panel: 'search' | 'privacy') => {
    setActiveToolPanel((prev) => (prev === panel ? 'none' : panel));
  };

  // Signed-out or unverified local mode
  if (!isVerifiedSignedIn) {
    return (
      <section
        data-testid="friends-view-signed-out"
        className="space-y-4 max-w-3xl mx-auto"
      >
        <div className="collectible-card rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_5px_0_#231B15] overflow-hidden dark:border-[#64766B] dark:bg-[#1B221E] dark:shadow-[0_5px_0_#080B09]">
          <div className="px-5 py-4 bg-[#1A4D38] text-[#FAF5E8] border-b-2 border-[#231B15] dark:border-[#64766B]">
            <p className="text-[11px] font-bold tracking-wide text-[#F5CE52]">
              Conexões de Leitura · Privacidade Opt-in
            </p>
            <h1 className="font-display text-2xl font-bold mt-0.5">
              Amigos no Lendora
            </h1>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <p className="text-sm text-[#231B15] leading-relaxed dark:text-[#F5EFE1]">
              Adicione amigos por nome, apelido ou código para visitar a{' '}
              <strong>estante compartilhada</strong> de cada um e acompanhar a{' '}
              <strong>posição na jornada</strong> — mesmo quando vocês não estiverem no mesmo clube.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border-2 border-[#231B15]/20 bg-[#F2EBD9] p-3.5 space-y-1 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
                <Search className="w-4 h-4 text-[#1A4D38] dark:text-[#62D39A]" aria-hidden="true" />
                <p className="text-xs font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  Busca por apelido ou código
                </p>
                <p className="text-[11px] text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
                  Sem exibir e-mail nem dados privados da sua conta.
                </p>
              </div>
              <div className="rounded-xl border-2 border-[#231B15]/20 bg-[#F2EBD9] p-3.5 space-y-1 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
                <BookOpen className="w-4 h-4 text-[#1A4D38] dark:text-[#62D39A]" aria-hidden="true" />
                <p className="text-xs font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  Estante livro a livro
                </p>
                <p className="text-[11px] text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
                  Só os livros marcados como compartilhados ficam visíveis.
                </p>
              </div>
              <div className="rounded-xl border-2 border-[#231B15]/20 bg-[#F2EBD9] p-3.5 space-y-1 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
                <Compass className="w-4 h-4 text-[#1A4D38] dark:text-[#62D39A]" aria-hidden="true" />
                <p className="text-xs font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  Posição na trilha fora do clube
                </p>
                <p className="text-[11px] text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
                  Veja onde seus amigos estão nas 160 casas quando compartilharem.
                </p>
              </div>
            </div>

            <div className="pt-1 flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-testid="friends-signin-button"
                onClick={onSignInGoogle}
                className="board-button bg-[#F5CE52] text-[#231B15] px-5 py-2.5 min-h-[44px] rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span>Entrar com Google para adicionar amigos</span>
              </button>
              <button
                type="button"
                onClick={onOpenClubs}
                className="px-4 py-2.5 min-h-[44px] rounded-xl border-2 border-[#231B15]/30 bg-[#FAF5E8] text-[#231B15] text-xs font-bold hover:border-[#231B15] cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]"
              >
                Ver Clubes (Livro em Comum)
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      data-testid="friends-view"
      className="space-y-3.5 max-w-4xl mx-auto pb-4"
    >
      {/* Topo Minimalista Editorial — Adicionar + Atalho rápido de link + Privacidade (sem caixas abertas por padrão) */}
      <header
        data-testid="friends-header-bar"
        className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#231B15]/14 dark:border-[#8FA396]/25"
      >
        <div className="flex items-baseline gap-2 min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#231B15] leading-tight dark:text-[#F5EFE1]">
            Amigos
          </h1>
          <span className="text-xs font-semibold text-[#5C4C40] tabular-nums whitespace-nowrap dark:text-[#C9C0AE]">
            · {friendsList.length}{' '}
            {friendsList.length === 1 ? 'conectado' : 'conectados'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="friends-search-toggle"
            aria-expanded={showSearchPanel}
            aria-controls="friends-search-panel"
            aria-label={showSearchPanel ? 'Fechar busca de amigos' : 'Adicionar amigo'}
            title={showSearchPanel ? 'Fechar busca' : 'Adicionar amigo'}
            onClick={() => togglePanel('search')}
            className={`min-h-[40px] min-w-[40px] px-2.5 rounded-xl border-2 text-xs font-extrabold inline-flex items-center justify-center whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] ${
              showSearchPanel
                ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#231B15] shadow-[0_2px_0_#231B15] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]'
                : 'bg-[#F5CE52] text-[#231B15] border-[#231B15] shadow-[0_2px_0_#231B15] hover:bg-[#f2c43a] dark:border-[#231B15] dark:shadow-[0_2px_0_#080B09]'
            }`}
          >
            {showSearchPanel ? (
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            aria-label="Copiar link de convite de amizade"
            title={ownFriendCode ? `Copiar link (${ownFriendCode})` : 'Copiar link de convite'}
            onClick={() => handleCopy('link')}
            className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-[#231B15]/25 bg-[#F2EBD9] hover:border-[#231B15] text-[#231B15] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
          >
            {copiedMode === 'link' ? (
              <Check className="w-4 h-4 text-[#1A4D38] shrink-0 dark:text-[#62D39A]" aria-hidden="true" />
            ) : (
              <Link2 className="w-4 h-4 text-[#1A4D38] shrink-0 dark:text-[#62D39A]" aria-hidden="true" />
            )}
            <span className="hidden md:inline">
              {copiedMode === 'link' ? 'Copiado' : 'Link'}
            </span>
          </button>

          <button
            type="button"
            data-testid="friends-privacy-toggle"
            aria-expanded={showPrivacyPanel}
            aria-controls="friends-privacy-panel"
            aria-label="Privacidade e código de amigo"
            title="Privacidade e código"
            onClick={() => togglePanel('privacy')}
            className={`min-h-[40px] min-w-[40px] px-2.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] ${
              showPrivacyPanel
                ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#231B15] dark:border-[#64766B]'
                : 'bg-[#F2EBD9] text-[#231B15] border-[#231B15]/25 hover:border-[#231B15] dark:bg-[#212A25] dark:text-[#F5EFE1] dark:border-[#8FA396]/35'
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Privacidade</span>
          </button>
        </div>
      </header>

      {/* Navegação enxuta para manter o Feed em foco e alternar para Amigos */}
      <div
        data-testid="friends-view-tabs"
        role="tablist"
        aria-label="Alternar visualização da tela de Amigos"
        className="inline-flex items-center gap-1 rounded-xl border border-[#231B15]/18 bg-[#F2EBD9] p-1 dark:border-[#8FA396]/25 dark:bg-[#212A25]"
      >
        {(
          [
            { key: 'feed', label: 'Feed', count: activityFeed.length },
            { key: 'friends', label: 'Amigos', count: friendsList.length },
          ] as const
        ).map((tab) => {
          const isActive = activeViewTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              data-testid={`friends-tab-${tab.key}`}
              aria-selected={isActive}
              onClick={() => setActiveViewTab(tab.key)}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] ${
                isActive
                  ? 'bg-[#1A4D38] text-[#FAF5E8] shadow-[0_1px_0_#231B15] dark:shadow-[0_1px_0_#080B09]'
                  : 'text-[#5C4C40] hover:text-[#231B15] dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== null && tab.count > 0 && (
                <span
                  className={`font-mono text-[10.5px] tabular-nums ${
                    isActive ? 'text-[#F5CE52]' : 'text-[#7A6A5B] dark:text-[#C9C0AE]'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Expandable On-Demand Search Drawer (Collapsed by default; Spark-safe submit-only query) */}
      {showSearchPanel && (
        <div
          id="friends-search-panel"
          data-testid="friends-search-panel"
          className="rounded-2xl border-2 border-[#231B15] bg-[#F2EBD9] shadow-[0_3px_0_#231B15] p-3.5 space-y-3 dark:border-[#64766B] dark:bg-[#212A25] dark:shadow-[0_3px_0_#080B09]"
        >
          <form
            onSubmit={handleSearchSubmit}
            data-testid="friends-search-form"
            className="space-y-2.5"
          >
            <label
              htmlFor="friends-search-input"
              className="block text-xs font-bold text-[#231B15] dark:text-[#F5EFE1]"
            >
              Buscar por nome, apelido ou código de amigo
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <Search
                  className="w-4 h-4 text-[#5C4C40] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none dark:text-[#C9C0AE]"
                  aria-hidden="true"
                />
                <input
                  id="friends-search-input"
                  data-testid="friends-search-input"
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Ex.: Clara, Leo ou LD-XXXX-XXXX"
                  maxLength={120}
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] text-sm text-[#231B15] placeholder:text-[#5C4C40]/70 focus:outline-none focus:ring-2 focus:ring-[#1A4D38] dark:border-[#64766B] dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:placeholder:text-[#9F9584]"
                />
              </div>

              <button
                type="submit"
                data-testid="friends-search-submit"
                disabled={searching}
                className="board-button bg-[#1A4D38] text-[#FAF5E8] px-4 py-2 min-h-[42px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-55"
              >
                {searching ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Search className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Buscar</span>
              </button>
            </div>

            {searchNotice && (
              <p
                data-testid="friends-search-notice"
                className="text-xs font-semibold text-[#5C4C40] dark:text-[#C9C0AE]"
              >
                {searchNotice}
              </p>
            )}

            {/* Search Results */}
            {hasSearched && enrichedSearchResults.length > 0 && (
              <div
                data-testid="friends-search-results"
                className="pt-2 space-y-2 border-t border-[#231B15]/15 dark:border-[#8FA396]/25"
              >
                <p className="text-[11px] font-bold text-[#5C4C40] dark:text-[#C9C0AE]">
                  Resultados ({enrichedSearchResults.length})
                </p>
                <div className="space-y-1.5">
                  {enrichedSearchResults.map((result) => {
                    const incomingMatch = incomingRequests.find(
                      (req) => req.senderUid === result.uid
                    );
                    const isSending = busyActionId === `send:${result.uid}`;

                    return (
                      <div
                        key={result.uid}
                        data-testid={`friends-search-result-${result.uid}`}
                        className="rounded-xl border border-[#231B15]/25 bg-[#FAF5E8] px-3 py-2 flex items-center justify-between gap-2.5 dark:border-[#8FA396]/35 dark:bg-[#1B221E]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PawnAvatar pawnId={result.pawnId} size="sm" />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#231B15] truncate dark:text-[#F5EFE1]">
                              {result.nickname}
                            </p>
                            <p className="text-[11px] text-[#5C4C40] dark:text-[#C9C0AE]">
                              {result.matchedBy === 'friend_code'
                                ? 'Encontrado pelo código'
                                : 'Leitor no Lendora'}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {result.relationStatus === 'friends' ? (
                            <button
                              type="button"
                              onClick={() => setSelectedFriendUid(result.uid)}
                              className="px-3 py-1.5 min-h-[38px] rounded-xl border-2 border-[#1A4D38] bg-[#FAF5E8] text-[#1A4D38] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer dark:border-[#62D39A] dark:bg-[#1B221E] dark:text-[#62D39A]"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Ver estante</span>
                            </button>
                          ) : result.relationStatus === 'outgoing_pending' ? (
                            <span className="px-2.5 py-1 text-[#5C4C40] text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap dark:text-[#C9C0AE]">
                              <Clock className="w-3.5 h-3.5" />
                              <span>Pendente</span>
                            </span>
                          ) : result.relationStatus === 'incoming_pending' &&
                            incomingMatch ? (
                            <button
                              type="button"
                              onClick={() => handleAcceptRequest(incomingMatch)}
                              disabled={busyActionId !== null}
                              className="board-button bg-[#1A4D38] text-[#FAF5E8] px-3 py-1.5 min-h-[38px] rounded-xl text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Aceitar</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              data-testid={`friends-add-${result.uid}`}
                              disabled={isSending}
                              onClick={() => handleSendRequest(result)}
                              className="board-button bg-[#F5CE52] text-[#231B15] px-3.5 py-1.5 min-h-[38px] rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-55"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              <span>{isSending ? 'Enviando...' : 'Adicionar'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Collapsible Opt-in Privacy + Code Controls */}
      {showPrivacyPanel && (
        <div
          id="friends-privacy-panel"
          data-testid="friends-privacy-panel"
          className="rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_3px_0_#231B15] p-3.5 space-y-3 dark:border-[#64766B] dark:bg-[#1B221E] dark:shadow-[0_3px_0_#080B09]"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="rounded-xl border border-[#231B15]/20 bg-[#F2EBD9]/75 p-3 flex items-start justify-between gap-3 cursor-pointer dark:border-[#8FA396]/25 dark:bg-[#212A25]/75">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  Aparecer na busca por apelido
                </p>
                <p className="text-[11px] text-[#5C4C40] leading-relaxed mt-0.5 dark:text-[#C9C0AE]">
                  Exibe apenas apelido e mascote. Se desativar, amigos ainda podem usar seu código direto.
                </p>
              </div>
              <input
                type="checkbox"
                data-testid="friends-toggle-discoverable"
                checked={privacySettings.discoverable}
                onChange={(e) =>
                  onUpdatePrivacySettings({
                    ...privacySettings,
                    discoverable: e.target.checked,
                  })
                }
                className="mt-1 w-4 h-4 accent-[#1A4D38] shrink-0 cursor-pointer"
              />
            </label>

            <label className="rounded-xl border border-[#231B15]/20 bg-[#F2EBD9]/75 p-3 flex items-start justify-between gap-3 cursor-pointer dark:border-[#8FA396]/25 dark:bg-[#212A25]/75">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  Compartilhar posição na trilha
                </p>
                <p className="text-[11px] text-[#5C4C40] leading-relaxed mt-0.5 dark:text-[#C9C0AE]">
                  Permite que amigos aceitos vejam sua casa atual no mapa mesmo fora de clubes.
                </p>
              </div>
              <input
                type="checkbox"
                data-testid="friends-toggle-share-position"
                checked={privacySettings.shareBoardPosition}
                onChange={(e) =>
                  onUpdatePrivacySettings({
                    ...privacySettings,
                    shareBoardPosition: e.target.checked,
                  })
                }
                className="mt-1 w-4 h-4 accent-[#1A4D38] shrink-0 cursor-pointer"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs text-[#5C4C40] dark:text-[#C9C0AE]">
            <span>
              Livros compartilhados com amigos e clubes:{' '}
              <strong className="text-[#231B15] tabular-nums dark:text-[#F5EFE1]">
                {sharedBooksCount}
              </strong>{' '}
              (opt-in por livro).
            </span>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="font-bold text-[#1A4D38] hover:underline inline-flex items-center gap-1 cursor-pointer dark:text-[#62D39A]"
            >
              <Library className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Gerenciar na Estante</span>
            </button>
          </div>
        </div>
      )}

      {/* Priority 1 (when present): Incoming Pending Friend Requests right at the top */}
      {incomingRequests.length > 0 && (
        <section
          data-testid="friends-incoming-requests"
          className="rounded-2xl border-2 border-[#231B15] bg-[#FFF8E3] shadow-[0_3px_0_#231B15] p-3 sm:p-3.5 space-y-2 dark:border-[#64766B] dark:bg-[#312814] dark:shadow-[0_3px_0_#080B09]"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-1.5">
            <h2 className="font-display text-sm sm:text-base font-bold text-[#231B15] dark:text-[#F5EFE1]">
              Convites recebidos ({incomingRequests.length})
            </h2>
            <span className="text-[11px] font-medium text-[#5C4C40] dark:text-[#C9C0AE]">
              Aceite para conectar estantes e jornada
            </span>
          </div>

          <div className="space-y-1.5">
            {incomingRequests.map((req) => {
              const busy =
                busyActionId === `accept:${req.id}` ||
                busyActionId === `reject:${req.id}`;
              return (
                <div
                  key={req.id}
                  data-testid={`friends-incoming-row-${req.id}`}
                  className="rounded-xl border border-[#231B15]/30 bg-[#FAF5E8] px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 dark:border-[#8FA396]/35 dark:bg-[#1B221E]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PawnAvatar pawnId={req.senderPawnId} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#231B15] truncate dark:text-[#F5EFE1]">
                        {req.senderNickname}
                      </p>
                      <p className="text-[11px] text-[#5C4C40] dark:text-[#C9C0AE]">
                        Quer adicionar você no Lendora
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-testid={`friends-accept-${req.id}`}
                      disabled={busy}
                      onClick={() => handleAcceptRequest(req)}
                      className="flex-1 sm:flex-initial board-button bg-[#1A4D38] text-[#FAF5E8] px-3 py-1.5 min-h-[38px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-55"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Aceitar</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`friends-reject-${req.id}`}
                      disabled={busy}
                      onClick={() => handleRejectRequest(req)}
                      className="flex-1 sm:flex-initial px-3 py-1.5 min-h-[38px] rounded-xl border border-[#231B15]/30 bg-[#F2EBD9] hover:border-[#231B15] text-[#231B15] text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-55 dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Recusar</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Lista Expansível de Amigos Conectados */}
      {activeViewTab === 'friends' && (
      <section
        data-testid="friends-list-section"
        className="rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_3px_0_#231B15] p-3.5 sm:p-4 dark:border-[#64766B] dark:bg-[#1B221E] dark:shadow-[0_3px_0_#080B09]"
      >
        <button
          type="button"
          data-testid="friends-list-toggle"
          aria-expanded={friendsListExpanded}
          aria-controls="friends-list-content"
          onClick={() => setFriendsListExpanded((prev) => !prev)}
          className={`w-full flex items-center justify-between gap-2 text-left cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] ${
            friendsListExpanded ? 'pb-2.5 border-b border-[#231B15]/12 dark:border-[#8FA396]/25' : ''
          }`}
        >
          <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#231B15] dark:text-[#F5EFE1]">
              Meus amigos ({friendsList.length})
            </h2>
            <span className="text-[11px] text-[#5C4C40] dark:text-[#C9C0AE]">
              Estante compartilhada e trilha
            </span>
          </div>
          <span
            className="w-7 h-7 rounded-lg border border-[#231B15]/20 bg-[#F2EBD9] text-[#1A4D38] inline-flex items-center justify-center shrink-0 dark:border-[#8FA396]/25 dark:bg-[#212A25] dark:text-[#62D39A]"
            aria-hidden="true"
          >
            {friendsListExpanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {friendsListExpanded && (
        <div id="friends-list-content" className="pt-2.5">
        {friendsList.length === 0 ? (
          <div
            data-testid="friends-empty-state"
            className="rounded-xl border border-dashed border-[#231B15]/25 bg-[#F2EBD9]/55 p-5 text-center space-y-2.5 dark:border-[#8FA396]/35 dark:bg-[#212A25]/55"
          >
            <Users
              className="w-6 h-6 text-[#1A4D38] mx-auto dark:text-[#62D39A]"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-display text-sm sm:text-base font-bold text-[#231B15] dark:text-[#F5EFE1]">
                Sua roda de amigos ainda está começando
              </p>
              <p className="text-xs text-[#5C4C40] max-w-md mx-auto leading-relaxed dark:text-[#C9C0AE]">
                Encontre leitores pelo apelido ou compartilhe seu link para visitar estantes e acompanhar a jornada juntos.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => setActiveToolPanel('search')}
                className="board-button bg-[#1A4D38] text-[#FAF5E8] px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Buscar leitor</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopy('link')}
                className="px-3.5 py-2 min-h-[40px] rounded-xl border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer dark:border-[#231B15]"
              >
                <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copiar link</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {friendsList.map((friend) => {
              const sharedPos = friend.sharedProgress?.shareBoardPosition
                ? friend.sharedProgress
                : null;
              const territory = sharedPos
                ? getTerritoryForTile(sharedPos.currentTile)
                : null;

              return (
                <article
                  key={friend.pairId}
                  data-testid={`friend-card-${friend.friendUid}`}
                  className="rounded-xl border border-[#231B15]/25 bg-[#F2EBD9]/70 px-3 py-2.5 flex items-center justify-between gap-2.5 dark:border-[#8FA396]/35 dark:bg-[#212A25]/70"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedFriendUid(friend.friendUid)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] rounded-lg"
                  >
                    <PawnAvatar pawnId={friend.pawnId} size="sm" />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-sm sm:text-[15px] font-bold text-[#231B15] truncate group-hover:text-[#1A4D38] transition-colors leading-tight dark:text-[#F5EFE1]">
                        {friend.nickname}
                      </h3>
                      {sharedPos && territory ? (
                        <p className="text-[11px] text-[#1A4D38] font-semibold truncate mt-0.5 tabular-nums dark:text-[#62D39A]">
                          Casa {sharedPos.currentTile} · {territory.name}
                        </p>
                      ) : (
                        <p className="text-[11px] text-[#5C4C40] truncate mt-0.5 dark:text-[#C9C0AE]">
                          Trilha privada
                        </p>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-testid={`friend-open-shelf-${friend.friendUid}`}
                      aria-label={`Ver estante de ${friend.nickname}`}
                      title={`Ver estante de ${friend.nickname}`}
                      onClick={() => setSelectedFriendUid(friend.friendUid)}
                      className="min-h-[36px] min-w-[36px] px-2 rounded-xl bg-[#1A4D38] hover:bg-[#143d2c] text-[#FAF5E8] border border-[#231B15] inline-flex items-center justify-center whitespace-nowrap cursor-pointer transition-colors dark:border-[#64766B]"
                    >
                      <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </button>

                    {sharedPos && (
                      <button
                        type="button"
                        data-testid={`friend-view-board-${friend.friendUid}`}
                        title={`Ver ${friend.nickname} na Casa ${sharedPos.currentTile}`}
                        onClick={() =>
                          onViewFriendOnBoard(sharedPos.currentTile)
                        }
                        className="px-2.5 py-1.5 min-h-[36px] rounded-xl bg-[#F5CE52] hover:bg-[#e8be3e] text-[#231B15] border border-[#231B15] text-[11.5px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors dark:border-[#231B15]"
                      >
                        <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="hidden sm:inline">Ver na trilha</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        </div>
        )}
      </section>
      )}

      {/* Feed de Amigos — Reações recebidas pelo usuário + Cards editoriais de novidades */}
      {activeViewTab === 'feed' && (
        <section
          data-testid="friends-activity-feed"
          aria-label="Feed de atividades dos amigos"
          className="space-y-3 pt-0.5"
        >
          {visibleReactionNotifications.length > 0 && (
            <div
              data-testid="friends-received-reactions"
              className="rounded-2xl border-2 border-[#231B15] bg-[#FFFDF6] shadow-[0_3px_0_#231B15] p-3 space-y-2 dark:border-[#64766B] dark:bg-[#1E2621] dark:shadow-[0_3px_0_#080B09]"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="friends-received-reactions-toggle"
                  aria-expanded={receivedReactionsExpanded}
                  onClick={() => setReceivedReactionsExpanded((prev) => !prev)}
                  className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                >
                  <span className="w-6 h-6 rounded-lg border border-[#231B15]/25 bg-[#FEE2E2] text-[#B91C1C] inline-flex items-center justify-center shrink-0 dark:border-[#8FA396]/35 dark:bg-[#381B1B] dark:text-[#FF8A7A]">
                    <Heart className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  </span>
                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                    <h2 className="font-display text-sm sm:text-base font-bold text-[#231B15] leading-tight dark:text-[#F5EFE1]">
                      Reações
                    </h2>
                    <span
                      data-testid="friends-received-reactions-unread"
                      className="px-1.5 py-0.5 rounded-md bg-[#F5CE52] border border-[#231B15] text-[10px] font-extrabold text-[#231B15] tabular-nums dark:border-[#231B15]"
                    >
                      {effectiveUnreadReactionsCount}{' '}
                      {effectiveUnreadReactionsCount === 1 ? 'nova' : 'novas'}
                    </span>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {onMarkReactionsSeen && (
                    <button
                      type="button"
                      data-testid="friends-mark-reactions-seen"
                      aria-label="Marcar todas as reações como vistas"
                      onClick={onMarkReactionsSeen}
                      className="min-h-[30px] px-2.5 py-1 rounded-lg border border-[#231B15]/30 bg-[#F2EBD9] hover:border-[#231B15] text-[11px] font-bold text-[#1A4D38] whitespace-nowrap cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#62D39A]"
                    >
                      Vistas
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={
                      receivedReactionsExpanded
                        ? 'Recolher reações'
                        : 'Expandir reações'
                    }
                    onClick={() => setReceivedReactionsExpanded((prev) => !prev)}
                    className="w-7 h-7 rounded-lg border border-[#231B15]/20 bg-[#F2EBD9] text-[#1A4D38] inline-flex items-center justify-center cursor-pointer dark:border-[#8FA396]/25 dark:bg-[#212A25] dark:text-[#62D39A]"
                  >
                    {receivedReactionsExpanded ? (
                      <ChevronUp className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {receivedReactionsExpanded && (
                <div className="space-y-1.5 pt-1.5 border-t border-[#231B15]/10 dark:border-[#8FA396]/25">
                  {(showAllReceivedReactions
                    ? visibleReactionNotifications
                    : visibleReactionNotifications.slice(0, 4)
                  ).map((reaction) => {
                    const isBookReaction =
                      reaction.targetType === 'friend_book' ||
                      reaction.targetType === 'club_book';
                    const actionText =
                      reaction.reactionType === 'want_to_read'
                        ? 'quer ler'
                        : 'curtiu';
                    const shortTargetTitle = formatShortReactionTargetTitle(
                      reaction.targetTitle
                    );
                    const relTime = formatRelativeFeedTime(
                      reaction.createdAt,
                      feedNowMs
                    );

                    return (
                      <div
                        key={reaction.id}
                        data-testid={`received-reaction-row-${reaction.id}`}
                        className="rounded-xl border border-[#231B15]/14 bg-[#FAF5E8] px-2.5 py-1.5 flex items-center justify-between gap-2 dark:border-[#8FA396]/25 dark:bg-[#1B221E]"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <PawnAvatar
                            pawnId={reaction.reactorPawnId}
                            outlineColor={reaction.reactorColorHex ?? undefined}
                            size="sm"
                          />
                          <p className="text-xs sm:text-[13px] text-[#231B15] leading-snug min-w-0 flex-1 dark:text-[#F5EFE1]">
                            <strong className="font-bold">
                              {reaction.reactorNickname}
                            </strong>{' '}
                            {actionText}{' '}
                            <span className="font-semibold text-[#1A4D38] dark:text-[#62D39A]">
                              &ldquo;{shortTargetTitle}&rdquo;
                            </span>
                            {relTime && (
                              <span className="text-[11px] font-medium text-[#7A6A5B] tabular-nums dark:text-[#C9C0AE]">
                                {' '}· {relTime}
                              </span>
                            )}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isBookReaction && (
                            <button
                              type="button"
                              onClick={() => {
                                if (onOpenBookFromReaction) {
                                  onOpenBookFromReaction(reaction.targetId);
                                } else {
                                  onOpenLibrary();
                                }
                              }}
                              className="min-h-[30px] px-2 py-1 rounded-lg border border-[#231B15]/20 bg-[#F2EBD9] hover:border-[#231B15] text-[11px] font-bold text-[#1A4D38] whitespace-nowrap cursor-pointer dark:border-[#8FA396]/25 dark:bg-[#212A25] dark:text-[#62D39A]"
                            >
                              Ver livro
                            </button>
                          )}
                          {onDismissReaction && (
                            <button
                              type="button"
                              data-testid={`dismiss-reaction-${reaction.id}`}
                              aria-label="Marcar reação como vista"
                              title="Marcar como vista"
                              onClick={() => onDismissReaction(reaction.id)}
                              className="w-7 h-7 rounded-lg border border-[#231B15]/20 bg-[#F2EBD9] hover:border-[#1A4D38] hover:bg-[#1A4D38] hover:text-[#FAF5E8] text-[#1A4D38] inline-flex items-center justify-center cursor-pointer transition-colors dark:border-[#8FA396]/25 dark:bg-[#212A25] dark:text-[#62D39A]"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {visibleReactionNotifications.length > 4 && (
                    <button
                      type="button"
                      onClick={() =>
                        setShowAllReceivedReactions((prev) => !prev)
                      }
                      className="w-full py-1 text-center text-[11.5px] font-bold text-[#1A4D38] hover:underline cursor-pointer dark:text-[#62D39A]"
                    >
                      {showAllReceivedReactions
                        ? 'Mostrar menos'
                        : `Ver todas (+${visibleReactionNotifications.length - 4})`}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex items-baseline justify-between gap-2 pb-1.5 border-b border-[#231B15]/14 dark:border-[#8FA396]/25">
            <div className="flex items-center gap-1.5 min-w-0">
              <Activity className="w-4 h-4 text-[#1A4D38] shrink-0 dark:text-[#62D39A]" aria-hidden="true" />
              <h2 className="font-display text-base sm:text-lg font-bold text-[#231B15] dark:text-[#F5EFE1]">
                Feed de Amigos
              </h2>
            </div>
            <span className="text-[11px] font-medium text-[#5C4C40] tabular-nums dark:text-[#C9C0AE]">
              {activityFeed.length > 0
                ? `${activityFeed.length} ${activityFeed.length === 1 ? 'novidade' : 'novidades'}`
                : 'Atividades recentes'}
            </span>
          </div>

          {activityFeed.length === 0 ? (
            <div
              data-testid="friends-feed-empty"
              className="rounded-2xl border border-dashed border-[#231B15]/22 bg-[#F2EBD9]/55 px-4 py-5 text-center dark:border-[#8FA396]/35 dark:bg-[#212A25]/55"
            >
              <p className="text-xs font-medium text-[#5C4C40] dark:text-[#C9C0AE]">
                Avanços na trilha, livros compartilhados com amigos e clubes e novas conexões aparecerão aqui.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {activityFeed.map((item) => {
                const { reactors, likedByMe } = resolveFeedEventReactions(item);
                const liveEvent =
                  currentUid && item.actorUid === currentUid
                    ? {
                        ...item,
                        actorPawnId: playerPawnId,
                        actorNickname: playerNickname,
                      }
                    : item;
                return (
                  <FriendFeedCard
                    key={item.id}
                    event={liveEvent}
                    currentUid={currentUid}
                    reactors={reactors}
                    likedByMe={likedByMe}
                    onToggleLike={handleToggleFeedLike}
                    onViewFriendOnBoard={onViewFriendOnBoard}
                    onOpenFriendShelf={(uid) => setSelectedFriendUid(uid)}
                    nowMs={feedNowMs}
                  />
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Convites Enviados Compactos (com resumo/expansão quando houver vários convites) */}
      {activeViewTab !== 'feed' && outgoingRequests.length > 0 && (
        <section
          data-testid="friends-outgoing-requests"
          className="rounded-xl border border-[#231B15]/20 bg-[#F2EBD9]/75 px-3.5 py-2.5 space-y-2 dark:border-[#8FA396]/25 dark:bg-[#212A25]/75"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold text-[#5C4C40] tabular-nums dark:text-[#C9C0AE]">
              Convites enviados ({outgoingRequests.length})
            </h2>
            {hiddenOutgoingCount > 0 && (
              <button
                type="button"
                data-testid="friends-outgoing-toggle"
                aria-expanded={outgoingExpanded}
                onClick={() => setOutgoingExpanded((prev) => !prev)}
                className="min-h-[30px] px-2 text-[11px] font-bold text-[#1A4D38] hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer dark:text-[#62D39A]"
              >
                {outgoingExpanded ? (
                  <>
                    <span>Recolher</span>
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    <span>Ver todos (+{hiddenOutgoingCount})</span>
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  </>
                )}
              </button>
            )}
          </div>

          <div className="divide-y divide-[#231B15]/10 dark:divide-[#8FA396]/25">
            {visibleOutgoingRequests.map((req) => (
              <div
                key={req.id}
                className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <PawnAvatar pawnId={req.recipientPawnId} size="sm" />
                  <p className="text-xs font-bold text-[#231B15] truncate dark:text-[#F5EFE1]">
                    {req.recipientNickname}
                    <span className="font-medium text-[#5C4C40] dark:text-[#C9C0AE]">
                      {' '}· Aguardando
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  data-testid={`friends-cancel-${req.id}`}
                  disabled={busyActionId === `cancel:${req.id}`}
                  onClick={() => handleCancelRequest(req)}
                  className="px-2.5 py-1 min-h-[32px] rounded-lg border border-[#231B15]/25 bg-[#FAF5E8] hover:border-[#231B15] text-[#231B15] text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-50 dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                >
                  Cancelar
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Friend Shared Shelf Modal (loads on demand when opened) */}
      <FriendShelfModal
        open={Boolean(selectedFriend)}
        friend={selectedFriend}
        currentUid={currentUid ?? ''}
        currentNickname={playerNickname}
        currentPawnId={playerPawnId}
        currentColorHex={playerColorHex}
        onClose={() => setSelectedFriendUid(null)}
        onViewFriendOnBoard={onViewFriendOnBoard}
        onRemoveFriend={handleRemoveFriend}
        onBooksLoaded={handleFriendBooksLoaded}
      />
    </section>
  );
};
