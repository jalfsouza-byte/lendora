import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildDesiredFriendSharedBooks,
  buildFriendBookReactionDocId,
  buildFriendCodeLookupPayload,
  buildFriendInviteLink,
  buildFriendSharedProgressPayload,
  buildReaderDirectoryPayload,
  buildReaderSearchKey,
  buildSocialReactionDocId,
  buildSocialReactionPayload,
  computeFriendSharedBooksDiff,
  computeMarkAllReactionsSeenMs,
  countUnreadSocialReactions,
  extractFriendCodeFromInput,
  filterUnreadSocialReactions,
  friendProgressToJourneyMarker,
  generateDeterministicFriendCode,
  getCanonicalPairUids,
  getCounterpartFromFriendship,
  getFriendPairId,
  groupReceivedBookReactionsByBookId,
  isValidFriendCode,
  isValidFriendRequestPayload,
  isValidSocialReactionPayload,
  normalizeFriendCode,
  normalizeNicknameForSearch,
  resolveFriendRelationStatus,
  sanitizeFriendCoverUrl,
  summarizeFriendBookReactions,
} from '../friendsHelpers';
import { createDefaultSaveData } from '../../engine/gameEngine';
import { createDefaultCoinWallet } from '../../engine/coinEconomy';
import type { Book, PlayerProfile } from '../../types/game';
import type {
  FriendBookReaction,
  FriendRequest,
  FriendSharedBook,
  FriendSharedProgress,
  Friendship,
  SocialReaction,
} from '../../types/friends';
import { MobileBottomNav } from '../../components/MobileBottomNav';
import { DesktopSidebarNav } from '../../components/DesktopSidebarNav';
import { FriendsView } from '../../components/FriendsView';
import { FriendShelfModal } from '../../components/friends/FriendShelfModal';
import {
  formatFeedReactorsLabel,
  formatRelativeFeedTime,
} from '../../components/friends/FriendFeedCard';
import { BookshelfGrid } from '../../components/library/BookshelfGrid';
import { BookListView } from '../../components/library/BookListView';
import { BookDetailSheet } from '../../components/library/BookDetailSheet';
import { buildClubBookReactionProjection } from '../clubSharedBooksHelpers';
import { CoinShopModal } from '../../components/coins/CoinShopModal';
import { formatShortReactionTargetTitle } from '../../components/friends/FriendFeedCard';
import { resolveReturnNavigation } from '../../components/club/clubNavigationHelpers';

const sampleProfile: PlayerProfile = {
  id: 'player_1',
  name: 'Marina Leitora',
  readerTitle: 'Exploradora',
  pawnId: 'owl',
  soundEnabled: true,
  demoSpeedTimer: false,
  dailyQuickMissionLimit: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function makeBook(overrides: Partial<Book> = {}): Book {
  return {
    id: 'book_1',
    title: 'A Casa dos Espíritos',
    author: 'Isabel Allende',
    genre: 'Ficção',
    totalPages: 420,
    currentPage: 210,
    format: 'book',
    status: 'reading',
    personalReward: 'Café especial secreto (privado)',
    completionRewardClaimed: false,
    epicRewardClaimed: false,
    coverUrl: 'https://covers.example.com/casa.jpg',
    rating: 5,
    sharedWithClub: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('1. Search normalization, single-field searchKey privacy, and zero-PII directory payloads', () => {
  assert.equal(normalizeNicknameForSearch('  Clara   Mendes! '), 'clara mendes');
  assert.equal(normalizeNicknameForSearch('João Ávila-99'), 'joao avila 99');

  assert.equal(buildReaderSearchKey('Clara Mendes', true), 'pub:clara mendes');
  assert.equal(buildReaderSearchKey('Clara Mendes', false), 'hidden');
  assert.equal(buildReaderSearchKey('!!!', true), 'pub:leitor');

  const code = generateDeterministicFriendCode('uid_alpha_123');
  assert.ok(isValidFriendCode(code));
  assert.equal(code, generateDeterministicFriendCode('uid_alpha_123'));
  assert.notEqual(code, generateDeterministicFriendCode('uid_beta_456'));

  const dirPayload = buildReaderDirectoryPayload({
    uid: 'uid_alpha_123',
    nickname: 'Clara Mendes',
    pawnId: 'fox',
    friendCode: code,
    discoverable: true,
    shareBoardPosition: true,
  });

  // Strict 7 keys (+ updatedAt = 8 keys in Firestore); ZERO email/saveData/private fields
  assert.deepEqual(Object.keys(dirPayload).sort(), [
    'discoverable',
    'friendCode',
    'nickname',
    'pawnId',
    'searchKey',
    'shareBoardPosition',
    'uid',
  ]);
  assert.equal('email' in dirPayload, false);
  assert.equal('saveData' in dirPayload, false);

  const codePayload = buildFriendCodeLookupPayload({
    code,
    uid: 'uid_alpha_123',
    nickname: 'Clara Mendes',
    pawnId: 'fox',
  });
  assert.deepEqual(Object.keys(codePayload).sort(), [
    'code',
    'nickname',
    'pawnId',
    'uid',
  ]);

  // Friend invite link builder & parser
  const link = buildFriendInviteLink(code, 'https://lendora.example');
  assert.equal(extractFriendCodeFromInput(link), code);
  assert.equal(extractFriendCodeFromInput(code.toLowerCase()), code);
  assert.equal(normalizeFriendCode(`  ${code.toLowerCase()} `), code);
  assert.equal(extractFriendCodeFromInput('Clara'), null);
});

test('2. Canonical pair IDs, anti-self-invite validation, and relationship resolution', () => {
  assert.equal(getFriendPairId('uid_b', 'uid_a'), 'uid_a__uid_b');
  assert.equal(getFriendPairId('uid_a', 'uid_b'), 'uid_a__uid_b');
  assert.deepEqual(getCanonicalPairUids('uid_z', 'uid_a'), ['uid_a', 'uid_z']);
  assert.throws(() => getFriendPairId('uid_same', 'uid_same'));

  const validReq: Record<string, unknown> = {
    id: 'uid_a__uid_b',
    pairUids: ['uid_a', 'uid_b'],
    senderUid: 'uid_a',
    recipientUid: 'uid_b',
    senderNickname: 'Alice',
    senderPawnId: 'owl',
    recipientNickname: 'Bruno',
    recipientPawnId: 'cat',
    status: 'pending',
    createdAt: 'ts',
    updatedAt: 'ts',
  };
  assert.equal(isValidFriendRequestPayload(validReq, 'uid_a__uid_b'), true);

  // Reject self-invite, unsorted pairUids, forged status, wrong pairId
  assert.equal(
    isValidFriendRequestPayload(
      { ...validReq, recipientUid: 'uid_a', pairUids: ['uid_a', 'uid_a'] },
      'uid_a__uid_a'
    ),
    false
  );
  assert.equal(
    isValidFriendRequestPayload(
      { ...validReq, pairUids: ['uid_b', 'uid_a'] },
      'uid_a__uid_b'
    ),
    false
  );
  assert.equal(
    isValidFriendRequestPayload({ ...validReq, status: 'admin_approved' }, 'uid_a__uid_b'),
    false
  );

  const friendship: Friendship = {
    id: 'uid_a__uid_b',
    pairUids: ['uid_a', 'uid_b'],
    uidA: 'uid_a',
    uidB: 'uid_b',
    nicknameA: 'Alice',
    pawnIdA: 'owl',
    nicknameB: 'Bruno',
    pawnIdB: 'cat',
    createdAt: '2026-02-01T00:00:00.000Z',
  };
  const pendingOutgoing: FriendRequest = {
    id: 'uid_a__uid_c',
    pairUids: ['uid_a', 'uid_c'],
    senderUid: 'uid_a',
    recipientUid: 'uid_c',
    senderNickname: 'Alice',
    senderPawnId: 'owl',
    recipientNickname: 'Carla',
    recipientPawnId: 'fox',
    status: 'pending',
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-02-01T00:00:00.000Z',
  };
  const pendingIncoming: FriendRequest = {
    id: 'uid_a__uid_d',
    pairUids: ['uid_a', 'uid_d'],
    senderUid: 'uid_d',
    recipientUid: 'uid_a',
    senderNickname: 'Diego',
    senderPawnId: 'frog',
    recipientNickname: 'Alice',
    recipientPawnId: 'owl',
    status: 'pending',
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-02-01T00:00:00.000Z',
  };

  assert.equal(
    resolveFriendRelationStatus({
      currentUid: 'uid_a',
      targetUid: 'uid_a',
      friendships: [friendship],
      requests: [pendingOutgoing, pendingIncoming],
    }),
    'self'
  );
  assert.equal(
    resolveFriendRelationStatus({
      currentUid: 'uid_a',
      targetUid: 'uid_b',
      friendships: [friendship],
      requests: [pendingOutgoing, pendingIncoming],
    }),
    'friends'
  );
  assert.equal(
    resolveFriendRelationStatus({
      currentUid: 'uid_a',
      targetUid: 'uid_c',
      friendships: [friendship],
      requests: [pendingOutgoing, pendingIncoming],
    }),
    'outgoing_pending'
  );
  assert.equal(
    resolveFriendRelationStatus({
      currentUid: 'uid_a',
      targetUid: 'uid_d',
      friendships: [friendship],
      requests: [pendingOutgoing, pendingIncoming],
    }),
    'incoming_pending'
  );
  assert.equal(
    resolveFriendRelationStatus({
      currentUid: 'uid_a',
      targetUid: 'uid_e',
      friendships: [friendship],
      requests: [pendingOutgoing, pendingIncoming],
    }),
    'none'
  );

  assert.deepEqual(getCounterpartFromFriendship(friendship, 'uid_a'), {
    friendUid: 'uid_b',
    nickname: 'Bruno',
    pawnId: 'cat',
  });
});

test('3. Opt-in friend shared books strictly exclude private books/fields, sanitize cover URLs, and diff idempotently', () => {
  const sharedBook = makeBook({
    id: 'book_shared',
    sharedWithClub: true,
    personalReward: 'SEGREDO_PESSOAL',
    coverUrl: 'https://covers.example.com/shared.jpg',
  });
  const privateBook = makeBook({
    id: 'book_private',
    title: 'Diário Secreto',
    sharedWithClub: false,
  });
  const unsafeCoverBook = makeBook({
    id: 'book_unsafe_cover',
    sharedWithClub: true,
    coverUrl: 'javascript:alert(1)',
  });

  const desired = buildDesiredFriendSharedBooks({
    books: [sharedBook, privateBook, unsafeCoverBook],
    ownerUid: 'uid_a',
    ownerNickname: 'Alice',
    ownerPawnId: 'owl',
  });

  assert.equal(desired.length, 2);
  assert.equal(desired.some((b) => b.id === 'book_private'), false);
  assert.equal('personalReward' in desired[0], false);
  assert.equal(desired[0].progressPercent, 50);
  assert.equal(desired[1].coverUrl, null);
  assert.equal(sanitizeFriendCoverUrl('data:image/png;base64,abc'), null);
  assert.equal(sanitizeFriendCoverUrl('http://insecure.example/a.jpg'), null);

  // Idempotent diff: zero writes when identical
  const existingDocs: FriendSharedBook[] = desired.map((item) => ({
    ...item,
    updatedAt: '2026-02-01T00:00:00.000Z',
  }));
  const emptyDiff = computeFriendSharedBooksDiff(desired, existingDocs);
  assert.equal(emptyDiff.toCreate.length, 0);
  assert.equal(emptyDiff.toUpdate.length, 0);
  assert.equal(emptyDiff.toDeleteIds.length, 0);

  // Unsharing a book deletes it cleanly
  const afterUnshare = computeFriendSharedBooksDiff([desired[0]], existingDocs);
  assert.deepEqual(afterUnshare.toDeleteIds, ['book_unsafe_cover']);
});

test('4. Friend reactions summary & opt-in friend journey marker outside clubs', () => {
  const reactions: FriendBookReaction[] = [
    {
      id: buildFriendBookReactionDocId('uid_b', 'loved'),
      bookId: 'book_1',
      bookOwnerUid: 'uid_a',
      reactorUid: 'uid_b',
      reactorNickname: 'Bruno',
      reactorPawnId: 'cat',
      reactionType: 'loved',
      createdAt: '2026-02-01T00:00:00.000Z',
    },
    {
      id: buildFriendBookReactionDocId('uid_c', 'loved'),
      bookId: 'book_1',
      bookOwnerUid: 'uid_a',
      reactorUid: 'uid_c',
      reactorNickname: 'Carla',
      reactorPawnId: 'fox',
      reactionType: 'loved',
      createdAt: '2026-02-01T00:00:00.000Z',
    },
    {
      id: buildFriendBookReactionDocId('uid_b', 'want_to_read'),
      bookId: 'book_1',
      bookOwnerUid: 'uid_a',
      reactorUid: 'uid_b',
      reactorNickname: 'Bruno',
      reactorPawnId: 'cat',
      reactionType: 'want_to_read',
      createdAt: '2026-02-01T00:00:00.000Z',
    },
  ];

  const summary = summarizeFriendBookReactions(reactions, 'uid_b');
  assert.equal(summary.lovedCount, 2);
  assert.equal(summary.wantToReadCount, 1);
  assert.equal(summary.reactedLovedByMe, true);
  assert.equal(summary.reactedWantToReadByMe, true);

  // Opted-in friend position projects to JourneyPlayerMarker
  const sharedProgress: FriendSharedProgress = {
    ...buildFriendSharedProgressPayload({
      uid: 'uid_b',
      nickname: 'Bruno',
      pawnId: 'cat',
      shareBoardPosition: true,
      routeVersion: 'expedition_160',
      currentTile: 64,
      lapsCompleted: 1,
      totalSteps: 224,
    }),
    updatedAt: '2026-02-01T00:00:00.000Z',
  };
  const marker = friendProgressToJourneyMarker(sharedProgress);
  assert.ok(marker);
  assert.equal(marker.id, 'uid_b');
  assert.equal(marker.tileIndex, 64);
  assert.equal(marker.hasPublishedProgress, true);
  assert.ok(marker.territoryName && marker.territoryName.length > 0);

  // Private friend position yields null (never leaked to map)
  const privateMarker = friendProgressToJourneyMarker({
    ...sharedProgress,
    shareBoardPosition: false,
  });
  assert.equal(privateMarker, null);
});

test('5. Security rules, blueprint, GameSaveData v6 19-key schema, and named Firestore DB remain intact', () => {
  const fresh = createDefaultSaveData();
  assert.equal(fresh.version, 6);
  assert.equal(Object.keys(fresh).length, 19);

  const firebaseConfigSrc = fs.readFileSync(
    path.resolve('firebase-applet-config.json'),
    'utf8'
  );
  assert.match(
    firebaseConfigSrc,
    /ai-studio-aventuraentrepgi-4ae72501-b526-4220-b6b4-129f25c0f197/
  );

  const rulesSrc = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  // Owner-only /users/{userId} isolation preserved
  assert.match(rulesSrc, /match \/users\/\{userId\}[\s\S]*?allow get: if isOwner\(userId\);/);
  assert.match(rulesSrc, /match \/users\/\{userId\}[\s\S]*?allow list: if false;/);

  // Friends security rules: Spark-safe limit, discoverable-only list, no friendCode enumeration, consent-gated friendship, areFriends gate on shelf/progress/reactions
  assert.match(rulesSrc, /match \/readerDirectory\/\{userId\}/);
  assert.match(rulesSrc, /request\.query\.limit <= 10/);
  assert.match(rulesSrc, /resource\.data\.searchKey >= 'pub:'/);
  assert.match(rulesSrc, /match \/friendCodes\/\{code\}[\s\S]*?allow list: if false;/);
  assert.match(rulesSrc, /match \/friendRequests\/\{pairId\}/);
  assert.match(rulesSrc, /match \/friendships\/\{pairId\}/);
  assert.match(rulesSrc, /match \/friendProfile\/\{docId\}/);
  assert.match(rulesSrc, /match \/friendSharedBooks\/\{bookId\}/);
  assert.match(rulesSrc, /areFriends\(request\.auth\.uid, userId\)/);

  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8')
  ) as {
    entities: Record<string, unknown>;
    firestore: Record<string, unknown>;
  };
  for (const entityName of [
    'ReaderDirectoryEntry',
    'FriendCodeLookup',
    'FriendRequest',
    'Friendship',
    'FriendSharedProgress',
    'FriendSharedBook',
    'FriendBookReaction',
  ]) {
    assert.ok(blueprint.entities[entityName], `Missing entity ${entityName}`);
  }
  assert.ok(blueprint.firestore['/readerDirectory/{userId}']);
  assert.ok(blueprint.firestore['/friendCodes/{code}']);
  assert.ok(blueprint.firestore['/friendRequests/{pairId}']);
  assert.ok(blueprint.firestore['/friendships/{pairId}']);
  assert.ok(blueprint.firestore['/users/{userId}/friendProfile/{docId}']);
  assert.ok(blueprint.firestore['/users/{userId}/friendSharedBooks/{bookId}']);
  assert.ok(
    blueprint.firestore[
      '/users/{userId}/friendSharedBooks/{bookId}/reactions/{reactionId}'
    ]
  );

  // Return navigation resolves new screens cleanly
  assert.equal(resolveReturnNavigation('friends', false).targetScreen, 'friends');
  assert.equal(resolveReturnNavigation('shop', false).targetScreen, 'shop');
});

test('6. SSR render checks: 5-slot MobileBottomNav, DesktopSidebarNav, FriendsView, FriendShelfModal, and Shop page mode', () => {
  const mobileNavHtml = renderToStaticMarkup(
    React.createElement(MobileBottomNav, {
      currentScreen: 'friends',
      activeMission: null,
      formattedTimer: null,
      onNavigate: () => {},
      onTapReadCenter: () => {},
      friendsAlertCount: 2,
      clubAlertCount: 1,
      clubNudgeCount: 1,
    })
  );
  assert.match(mobileNavHtml, /grid-cols-5/);
  assert.match(mobileNavHtml, /data-testid="mobile-nav-library"/);
  assert.match(mobileNavHtml, /data-testid="mobile-nav-friends"/);
  assert.match(mobileNavHtml, /data-testid="mobile-nav-read-center"/);
  assert.match(mobileNavHtml, /data-testid="mobile-nav-club"/);
  assert.match(mobileNavHtml, /data-testid="mobile-nav-shop"/);
  assert.match(mobileNavHtml, /data-testid="mobile-friends-badge"/);
  assert.match(mobileNavHtml, /data-testid="mobile-club-nudge-badge"/);

  // Order strictly places Estante -> Amigos -> Ler (center) -> Clubes -> Loja
  const idxLibrary = mobileNavHtml.indexOf('mobile-nav-library');
  const idxFriends = mobileNavHtml.indexOf('mobile-nav-friends');
  const idxRead = mobileNavHtml.indexOf('mobile-nav-read-center');
  const idxClub = mobileNavHtml.indexOf('mobile-nav-club');
  const idxShop = mobileNavHtml.indexOf('mobile-nav-shop');
  assert.ok(idxLibrary < idxFriends && idxFriends < idxRead && idxRead < idxClub && idxClub < idxShop);

  const desktopNavHtml = renderToStaticMarkup(
    React.createElement(DesktopSidebarNav, {
      currentScreen: 'shop',
      onNavigate: () => {},
      onTapReadCenter: () => {},
      onOpenRoulette: () => {},
      profile: sampleProfile,
      activeMission: null,
      formattedTimer: null,
      friendsAlertCount: 1,
      coinBalance: 85,
      onOpenCoinShop: () => {},
    })
  );
  assert.match(desktopNavHtml, /Amigos/);
  assert.match(desktopNavHtml, /Livro em Comum/);
  assert.match(desktopNavHtml, /Loja/);
  assert.match(desktopNavHtml, /sidebar-profile-avatar-button/);

  // FriendsView signed-out prompt
  const signedOutHtml = renderToStaticMarkup(
    React.createElement(FriendsView, {
      cloudUser: null,
      playerNickname: 'Marina',
      playerPawnId: 'owl',
      sharedBooksCount: 1,
      directoryEntry: null,
      privacySettings: { discoverable: true, shareBoardPosition: true },
      friendRequests: [],
      friendships: [],
      friendsProgressByUid: {},
      onUpdatePrivacySettings: async () => {},
      onSignInGoogle: () => {},
      onViewFriendOnBoard: () => {},
      onOpenLibrary: () => {},
      onOpenClubs: () => {},
    })
  );
  assert.match(signedOutHtml, /data-testid="friends-view-signed-out"/);
  assert.match(signedOutHtml, /Entrar com Google/);

  // FriendsView signed-in with incoming request + connected friend (zero email leaked in cards)
  const signedInHtml = renderToStaticMarkup(
    React.createElement(FriendsView, {
      cloudUser: {
        uid: 'uid_a',
        displayName: 'Marina',
        email: 'marina.privado@example.com',
        photoURL: null,
        emailVerified: true,
      },
      playerNickname: 'Marina',
      playerPawnId: 'owl',
      sharedBooksCount: 2,
      directoryEntry: {
        uid: 'uid_a',
        nickname: 'Marina',
        searchKey: 'pub:marina',
        pawnId: 'owl',
        friendCode: 'LD-ABCD-EFGH',
        discoverable: true,
        shareBoardPosition: true,
        updatedAt: '2026-02-01T00:00:00.000Z',
      },
      privacySettings: { discoverable: true, shareBoardPosition: true },
      friendRequests: [
        {
          id: 'uid_a__uid_d',
          pairUids: ['uid_a', 'uid_d'],
          senderUid: 'uid_d',
          recipientUid: 'uid_a',
          senderNickname: 'Diego',
          senderPawnId: 'frog',
          recipientNickname: 'Marina',
          recipientPawnId: 'owl',
          status: 'pending',
          createdAt: '2026-02-01T00:00:00.000Z',
          updatedAt: '2026-02-01T00:00:00.000Z',
        },
      ],
      friendships: [
        {
          id: 'uid_a__uid_b',
          pairUids: ['uid_a', 'uid_b'],
          uidA: 'uid_a',
          uidB: 'uid_b',
          nicknameA: 'Marina',
          pawnIdA: 'owl',
          nicknameB: 'Bruno',
          pawnIdB: 'cat',
          createdAt: '2026-02-01T00:00:00.000Z',
        },
      ],
      friendsProgressByUid: {
        uid_b: {
          uid: 'uid_b',
          nickname: 'Bruno',
          pawnId: 'cat',
          shareBoardPosition: true,
          routeVersion: 'expedition_160',
          currentTile: 45,
          lapsCompleted: 0,
          totalSteps: 44,
          updatedAt: '2026-02-01T00:00:00.000Z',
        },
      },
      onUpdatePrivacySettings: async () => {},
      onSignInGoogle: () => {},
      onViewFriendOnBoard: () => {},
      onOpenLibrary: () => {},
      onOpenClubs: () => {},
    })
  );
  assert.match(signedInHtml, /data-testid="friends-view"/);
  assert.match(signedInHtml, /data-testid="friends-header-bar"/);
  assert.match(signedInHtml, /data-testid="friends-search-toggle"/);
  assert.match(signedInHtml, /aria-label="Adicionar amigo"/);
  assert.equal(signedInHtml.includes('data-testid="friends-tab-all"'), false);
  assert.match(signedInHtml, /data-testid="friends-tab-feed"[^>]*aria-selected="true"/);
  assert.match(signedInHtml, /data-testid="friends-tab-friends"[^>]*aria-selected="false"/);
  assert.match(signedInHtml, /data-testid="friends-activity-feed"/);
  assert.match(signedInHtml, /Feed de Amigos/);
  assert.match(signedInHtml, /data-testid="friends-feed-item-trail"/);
  assert.match(signedInHtml, /Casa 45/);
  assert.equal(signedInHtml.includes('data-testid="friends-compact-code-bar"'), false);
  assert.match(signedInHtml, /LD-ABCD-EFGH/);
  assert.match(signedInHtml, /Convites recebidos \(1\)/);
  assert.match(signedInHtml, /Diego/);
  assert.match(signedInHtml, /Bruno/);
  assert.equal(signedInHtml.includes('marina.privado@example.com'), false);

  // Feed-first layout priority: search form is collapsed by default,
  // incoming requests appear before Feed de Amigos without redundant bottom aside
  assert.equal(signedInHtml.includes('data-testid="friends-search-form"'), false);
  const idxHeader = signedInHtml.indexOf('data-testid="friends-header-bar"');
  const idxIncoming = signedInHtml.indexOf('data-testid="friends-incoming-requests"');
  const idxFeed = signedInHtml.indexOf('data-testid="friends-activity-feed"');
  assert.ok(
    idxHeader >= 0 && idxHeader < idxIncoming && idxIncoming < idxFeed,
    'Expected header -> incoming requests -> Feed de Amigos ordering'
  );

  // Navigating to Amigos tab shows expandable Meus amigos section
  const friendsTabHtml = renderToStaticMarkup(
    React.createElement(FriendsView, {
      cloudUser: {
        uid: 'uid_a',
        displayName: 'Marina',
        email: 'marina.privado@example.com',
        photoURL: null,
        emailVerified: true,
      },
      playerNickname: 'Marina',
      playerPawnId: 'owl',
      sharedBooksCount: 2,
      directoryEntry: null,
      privacySettings: { discoverable: true, shareBoardPosition: true },
      friendRequests: [],
      friendships: [
        {
          id: 'uid_a__uid_b',
          pairUids: ['uid_a', 'uid_b'],
          uidA: 'uid_a',
          uidB: 'uid_b',
          nicknameA: 'Marina',
          pawnIdA: 'owl',
          nicknameB: 'Bruno',
          pawnIdB: 'cat',
          createdAt: '2026-02-01T00:00:00.000Z',
        },
      ],
      friendsProgressByUid: {
        uid_b: {
          uid: 'uid_b',
          nickname: 'Bruno',
          pawnId: 'cat',
          shareBoardPosition: true,
          routeVersion: 'expedition_160',
          currentTile: 45,
          lapsCompleted: 0,
          totalSteps: 44,
          updatedAt: '2026-02-01T00:00:00.000Z',
        },
      },
      initialViewTab: 'friends',
      onUpdatePrivacySettings: async () => {},
      onSignInGoogle: () => {},
      onViewFriendOnBoard: () => {},
      onOpenLibrary: () => {},
      onOpenClubs: () => {},
    })
  );
  assert.match(friendsTabHtml, /data-testid="friends-tab-friends"[^>]*aria-selected="true"/);
  assert.match(friendsTabHtml, /data-testid="friends-list-section"/);
  assert.match(friendsTabHtml, /data-testid="friends-list-toggle"[^>]*aria-expanded="true"/);
  assert.match(friendsTabHtml, /aria-label="Ver estante de Bruno"/);
  assert.match(friendsTabHtml, /Ver na trilha/);

  // Collapsed state of Meus amigos section hides list body cleanly
  const friendsTabCollapsedHtml = renderToStaticMarkup(
    React.createElement(FriendsView, {
      cloudUser: {
        uid: 'uid_a',
        displayName: 'Marina',
        email: 'marina.privado@example.com',
        photoURL: null,
        emailVerified: true,
      },
      playerNickname: 'Marina',
      playerPawnId: 'owl',
      sharedBooksCount: 2,
      directoryEntry: null,
      privacySettings: { discoverable: true, shareBoardPosition: true },
      friendRequests: [],
      friendships: [
        {
          id: 'uid_a__uid_b',
          pairUids: ['uid_a', 'uid_b'],
          uidA: 'uid_a',
          uidB: 'uid_b',
          nicknameA: 'Marina',
          pawnIdA: 'owl',
          nicknameB: 'Bruno',
          pawnIdB: 'cat',
          createdAt: '2026-02-01T00:00:00.000Z',
        },
      ],
      friendsProgressByUid: {},
      initialViewTab: 'friends',
      initialFriendsListExpanded: false,
      onUpdatePrivacySettings: async () => {},
      onSignInGoogle: () => {},
      onViewFriendOnBoard: () => {},
      onOpenLibrary: () => {},
      onOpenClubs: () => {},
    })
  );
  assert.match(friendsTabCollapsedHtml, /data-testid="friends-list-toggle"[^>]*aria-expanded="false"/);
  assert.equal(friendsTabCollapsedHtml.includes('id="friends-list-content"'), false);

  // Outgoing invites summarize & collapse cleanly when there are more than 2 pending invites
  const manyOutgoingHtml = renderToStaticMarkup(
    React.createElement(FriendsView, {
      cloudUser: {
        uid: 'uid_a',
        displayName: 'Marina',
        email: 'marina.privado@example.com',
        photoURL: null,
        emailVerified: true,
      },
      playerNickname: 'Marina',
      playerPawnId: 'owl',
      sharedBooksCount: 1,
      directoryEntry: null,
      privacySettings: { discoverable: true, shareBoardPosition: true },
      friendRequests: ['uid_x1', 'uid_x2', 'uid_x3'].map((targetUid, i) => ({
        id: `uid_a__${targetUid}`,
        pairUids: ['uid_a', targetUid] as [string, string],
        senderUid: 'uid_a',
        recipientUid: targetUid,
        senderNickname: 'Marina',
        senderPawnId: 'owl' as const,
        recipientNickname: `Leitor ${i + 1}`,
        recipientPawnId: 'fox' as const,
        status: 'pending' as const,
        createdAt: `2026-02-0${i + 1}T00:00:00.000Z`,
        updatedAt: `2026-02-0${i + 1}T00:00:00.000Z`,
      })),
      friendships: [],
      friendsProgressByUid: {},
      initialViewTab: 'friends',
      onUpdatePrivacySettings: async () => {},
      onSignInGoogle: () => {},
      onViewFriendOnBoard: () => {},
      onOpenLibrary: () => {},
      onOpenClubs: () => {},
    })
  );
  assert.match(manyOutgoingHtml, /data-testid="friends-outgoing-requests"/);
  assert.match(manyOutgoingHtml, /Convites enviados \(3\)/);
  assert.match(manyOutgoingHtml, /data-testid="friends-outgoing-toggle"/);
  assert.match(manyOutgoingHtml, /Ver todos \(\+1\)/);
  assert.match(manyOutgoingHtml, /Leitor 1/);
  assert.match(manyOutgoingHtml, /Leitor 2/);
  assert.equal(manyOutgoingHtml.includes('Leitor 3'), false);

  // When arriving via ?friendCode=... deep-link, search panel expands automatically
  const deepLinkHtml = renderToStaticMarkup(
    React.createElement(FriendsView, {
      cloudUser: {
        uid: 'uid_a',
        displayName: 'Marina',
        email: 'marina.privado@example.com',
        photoURL: null,
        emailVerified: true,
      },
      playerNickname: 'Marina',
      playerPawnId: 'owl',
      sharedBooksCount: 2,
      directoryEntry: null,
      privacySettings: { discoverable: true, shareBoardPosition: true },
      friendRequests: [],
      friendships: [],
      friendsProgressByUid: {},
      initialFriendCode: 'LD-WXYZ-1234',
      onUpdatePrivacySettings: async () => {},
      onSignInGoogle: () => {},
      onViewFriendOnBoard: () => {},
      onOpenLibrary: () => {},
      onOpenClubs: () => {},
    })
  );
  assert.match(deepLinkHtml, /data-testid="friends-search-panel"/);
  assert.match(deepLinkHtml, /data-testid="friends-search-form"/);
  assert.match(deepLinkHtml, /LD-WXYZ-1234/);

  // FriendShelfModal with shared books & reactions
  const shelfModalHtml = renderToStaticMarkup(
    React.createElement(FriendShelfModal, {
      open: true,
      friend: {
        pairId: 'uid_a__uid_b',
        friendUid: 'uid_b',
        nickname: 'Bruno',
        pawnId: 'cat',
        connectedAt: '2026-02-01T00:00:00.000Z',
        sharedProgress: {
          uid: 'uid_b',
          nickname: 'Bruno',
          pawnId: 'cat',
          shareBoardPosition: true,
          routeVersion: 'expedition_160',
          currentTile: 45,
          lapsCompleted: 0,
          totalSteps: 44,
          updatedAt: '2026-02-01T00:00:00.000Z',
        },
      },
      currentUid: 'uid_a',
      currentNickname: 'Marina',
      currentPawnId: 'owl',
      onClose: () => {},
      onViewFriendOnBoard: () => {},
      onRemoveFriend: async () => {},
      initialBooks: [
        {
          id: 'book_1',
          sourceBookId: 'book_1',
          ownerUid: 'uid_b',
          ownerNickname: 'Bruno',
          ownerPawnId: 'cat',
          title: 'Duna',
          author: 'Frank Herbert',
          genre: 'Ficção Científica',
          format: 'book',
          status: 'reading',
          currentPage: 150,
          totalPages: 600,
          progressPercent: 25,
          rating: 5,
          coverUrl: null,
          updatedAt: '2026-02-01T00:00:00.000Z',
        },
      ],
      initialReactionsByBookId: {},
    })
  );
  assert.match(shelfModalHtml, /data-testid="friend-shelf-modal"/);
  assert.match(shelfModalHtml, /Duna/);
  assert.match(shelfModalHtml, /Amei/);
  assert.match(shelfModalHtml, /Quero!/);
  assert.match(shelfModalHtml, /Ver na trilha/);
  assert.match(shelfModalHtml, /Remover amigo/);

  // CoinShopModal integrated page mode
  const shopPageHtml = renderToStaticMarkup(
    React.createElement(CoinShopModal, {
      open: true,
      mode: 'page',
      onClose: () => {},
      wallet: createDefaultCoinWallet('player_1'),
      profile: sampleProfile,
      todayKey: '2026-02-01',
      currentStreak: 3,
      isReadingLocked: false,
      rescueEligibility: {
        eligible: false,
        reason: 'no_recent_break_24h',
        targetDateKey: null,
        restoredStreakPreview: 0,
        cooldownDaysRemaining: 0,
      },
      onBuyRouletteReroll: () => {},
      onBuyStreakFreeze: () => {},
      onBuyNextSessionBoost: () => {},
      onBuyStreakRescue24h: () => {},
      onBuyCosmetic: () => {},
      onToggleEquipCosmetic: () => {},
    })
  );
  assert.match(shopPageHtml, /data-testid="coin-shop-page"/);
  assert.match(shopPageHtml, /Cofre e Loja de Moedas/);
});

test('7. Feed de Amigos social cards: relative time, thematic illustrations, heart reactions, mini-avatar reactors line, and Tudo/Feed/Amigos tabs', () => {
  const nowMs = Date.parse('2026-12-04T12:00:00.000Z');
  assert.equal(
    formatRelativeFeedTime(new Date(nowMs - 30_000).toISOString(), nowMs),
    'agora'
  );
  assert.equal(
    formatRelativeFeedTime(new Date(nowMs - 16 * 3_600_000).toISOString(), nowMs),
    '16 h'
  );
  assert.equal(
    formatRelativeFeedTime(new Date(nowMs - 26 * 3_600_000).toISOString(), nowMs),
    '1 d'
  );

  assert.equal(formatFeedReactorsLabel([], 'uid_a'), null);
  assert.equal(
    formatFeedReactorsLabel(
      [{ uid: 'uid_a', nickname: 'Marina', pawnId: 'owl' }],
      'uid_a'
    ),
    'Você curtiu'
  );
  assert.equal(
    formatFeedReactorsLabel(
      [
        { uid: 'uid_a', nickname: 'Marina', pawnId: 'owl' },
        { uid: 'uid_b', nickname: 'Bruno', pawnId: 'cat' },
      ],
      'uid_a'
    ),
    'Curtiu com Bruno'
  );
  assert.equal(
    formatFeedReactorsLabel(
      [
        { uid: 'uid_b', nickname: 'Bruno', pawnId: 'cat' },
        { uid: 'uid_c', nickname: 'Clara', pawnId: 'fox' },
      ],
      'uid_a'
    ),
    'Bruno e Clara curtiram'
  );

  const feedHtml = renderToStaticMarkup(
    React.createElement(FriendsView, {
      cloudUser: {
        uid: 'uid_a',
        displayName: 'Marina',
        email: 'marina.privado@example.com',
        photoURL: null,
        emailVerified: true,
      },
      playerNickname: 'Marina',
      playerPawnId: 'owl',
      sharedBooksCount: 3,
      directoryEntry: null,
      privacySettings: { discoverable: true, shareBoardPosition: true },
      friendRequests: [],
      friendships: [
        {
          id: 'uid_a__uid_b',
          pairUids: ['uid_a', 'uid_b'],
          uidA: 'uid_a',
          uidB: 'uid_b',
          nicknameA: 'Marina',
          pawnIdA: 'owl',
          nicknameB: 'Bruno',
          pawnIdB: 'cat',
          createdAt: new Date(nowMs - 26 * 3_600_000).toISOString(),
        },
      ],
      friendsProgressByUid: {
        uid_b: {
          uid: 'uid_b',
          nickname: 'Bruno',
          pawnId: 'cat',
          shareBoardPosition: true,
          routeVersion: 'expedition_160',
          currentTile: 62,
          lapsCompleted: 1,
          totalSteps: 221,
          updatedAt: new Date(nowMs - 45_000).toISOString(),
        },
      },
      recentFriendBooks: [
        {
          id: 'book_99',
          sourceBookId: 'book_99',
          ownerUid: 'uid_b',
          ownerNickname: 'Bruno',
          ownerPawnId: 'cat',
          title: 'O Nome do Vento',
          author: 'Patrick Rothfuss',
          genre: 'Fantasia',
          format: 'book',
          status: 'completed',
          currentPage: 656,
          totalPages: 656,
          progressPercent: 100,
          rating: 5,
          coverUrl: null,
          updatedAt: new Date(nowMs - 16 * 3_600_000).toISOString(),
        },
      ],
      recentFriendReactionsByBookId: {
        'uid_b:book_99': [
          {
            id: 'uid_c__loved',
            bookId: 'book_99',
            bookOwnerUid: 'uid_b',
            reactorUid: 'uid_c',
            reactorNickname: 'Clara',
            reactorPawnId: 'fox',
            reactionType: 'loved',
            createdAt: new Date(nowMs - 2 * 3_600_000).toISOString(),
          },
        ],
      },
      initialLikedFeedEventIds: ['trail:uid_b', 'book:uid_b:book_99'],
      feedNowMs: nowMs,
      onUpdatePrivacySettings: async () => {},
      onSignInGoogle: () => {},
      onViewFriendOnBoard: () => {},
      onOpenLibrary: () => {},
      onOpenClubs: () => {},
    })
  );

  // Minimalist Feed / Amigos switcher tabs present (no Tudo tab)
  assert.match(feedHtml, /data-testid="friends-view-tabs"/);
  assert.equal(feedHtml.includes('data-testid="friends-tab-all"'), false);
  assert.match(feedHtml, /data-testid="friends-tab-feed"[^>]*aria-selected="true"/);
  assert.match(feedHtml, /data-testid="friends-tab-friends"/);

  // Relative timestamps ("agora", "16 h", "1 d")
  assert.match(feedHtml, />agora</);
  assert.match(feedHtml, />16 h</);
  assert.match(feedHtml, />1 d</);

  // Discreet thematic illustrations for trail, book, and connection events
  assert.match(feedHtml, /data-testid="friends-feed-art-trail"/);
  assert.match(feedHtml, /data-testid="friends-feed-art-book"/);
  assert.match(feedHtml, /data-testid="friends-feed-art-connection"/);

  // Heart reaction buttons + mini-avatar reactors line
  assert.match(feedHtml, /data-testid="friends-feed-like-trail:uid_b"/);
  assert.match(feedHtml, /data-testid="friends-feed-like-book:uid_b:book_99"/);
  assert.match(feedHtml, /data-testid="friends-feed-reactors-trail:uid_b"/);
  assert.match(feedHtml, /Você curtiu/);
  assert.match(feedHtml, /data-testid="friends-feed-reactors-book:uid_b:book_99"/);
  assert.match(feedHtml, /Curtiu com Clara/);

  // Concise activity lines & zero email leakage
  assert.match(feedHtml, /Avançou para a Casa 62/);
  assert.match(feedHtml, /Concluiu &quot;O Nome do Vento&quot;\./);
  assert.equal(feedHtml.includes('marina.privado@example.com'), false);
});

test('8. Social reactions persistence, rules/blueprint coverage, and recipient visibility in FriendsView & Library', () => {
  const nowIso = '2026-12-06T10:00:00.000Z';

  // 1. Deterministic IDs + strict payload builder & validator
  const feedDocId = buildSocialReactionDocId({
    reactorUid: 'uid_b',
    targetType: 'feed_activity',
    targetId: 'trail:uid_a',
    reactionType: 'like',
  });
  assert.match(feedDocId, /^uid_b__fa_[0-9a-f]{8}_trail_uid_a_lk$/);

  const validFeedPayload: SocialReaction = {
    ...buildSocialReactionPayload({
      targetUid: 'uid_a',
      reactorUid: 'uid_b',
      reactorNickname: 'Bruno',
      reactorPawnId: 'cat',
      reactorColorHex: '#7D8794',
      targetType: 'feed_activity',
      targetId: 'trail:uid_a',
      targetTitle: 'Avançou para a Casa 45',
      reactionType: 'like',
      sourceContext: 'friends',
      clubId: null,
    }),
    createdAt: nowIso,
  };
  assert.equal(
    isValidSocialReactionPayload(
      validFeedPayload as unknown as Record<string, unknown>,
      'uid_a',
      validFeedPayload.id
    ),
    true
  );

  // Reject self-reaction
  assert.equal(
    isValidSocialReactionPayload(
      { ...validFeedPayload, reactorUid: 'uid_a' },
      'uid_a',
      validFeedPayload.id
    ),
    false
  );

  // Reject invalid hex color
  assert.equal(
    isValidSocialReactionPayload(
      { ...validFeedPayload, reactorColorHex: 'not-a-hex' },
      'uid_a',
      validFeedPayload.id
    ),
    false
  );

  // Club reaction requires valid clubId
  const validClubPayload: SocialReaction = {
    ...buildSocialReactionPayload({
      targetUid: 'uid_a',
      reactorUid: 'uid_c',
      reactorNickname: 'Clara',
      reactorPawnId: 'fox',
      reactorColorHex: '#D96B27',
      targetType: 'club_book',
      targetId: 'book_1',
      targetTitle: 'Duna',
      reactionType: 'want_to_read',
      sourceContext: 'club',
      clubId: 'club_123456',
    }),
    createdAt: '2026-12-06T10:05:00.000Z',
  };
  assert.equal(
    isValidSocialReactionPayload(
      validClubPayload as unknown as Record<string, unknown>,
      'uid_a',
      validClubPayload.id
    ),
    true
  );
  assert.equal(
    isValidSocialReactionPayload(
      { ...validClubPayload, clubId: null },
      'uid_a',
      validClubPayload.id
    ),
    false
  );

  // 2. Grouping book reactions from friend_book + club_book + legacy clubSharedBooks (deduplicated)
  const friendBookReaction: SocialReaction = {
    ...buildSocialReactionPayload({
      targetUid: 'uid_a',
      reactorUid: 'uid_b',
      reactorNickname: 'Bruno',
      reactorPawnId: 'cat',
      reactorColorHex: '#7D8794',
      targetType: 'friend_book',
      targetId: 'book_1',
      targetTitle: 'Duna',
      reactionType: 'loved',
      sourceContext: 'friends',
      clubId: null,
    }),
    createdAt: '2026-12-06T09:50:00.000Z',
  };

  const grouped = groupReceivedBookReactionsByBookId({
    socialReactions: [validFeedPayload, friendBookReaction, validClubPayload],
    clubSharedBooks: [
      {
        id: 'uid_a__book_1',
        clubId: 'club_123456',
        ownerUid: 'uid_a',
        ownerNickname: 'Marina',
        ownerPawnId: 'owl',
        sourceBookId: 'book_1',
        title: 'Duna',
        author: 'Frank Herbert',
        genre: 'Ficção Científica',
        format: 'book',
        status: 'reading',
        currentPage: 100,
        totalPages: 600,
        progressPercent: 17,
        rating: 5,
        coverUrl: null,
        updatedAt: nowIso,
      },
      // Duplicate of validClubPayload — should be deduplicated
      {
        ...buildClubBookReactionProjection({
          clubId: 'club_123456',
          reactorUid: 'uid_c',
          reactorNickname: 'Clara',
          reactorPawnId: 'fox',
          targetBookId: 'uid_a__book_1',
          targetOwnerUid: 'uid_a',
          reactionType: 'want',
        }),
        updatedAt: '2026-12-06T10:05:00.000Z',
      },
      // Additional legacy club reaction — should be included
      {
        ...buildClubBookReactionProjection({
          clubId: 'club_123456',
          reactorUid: 'uid_d',
          reactorNickname: 'Diego',
          reactorPawnId: 'frog',
          targetBookId: 'uid_a__book_1',
          targetOwnerUid: 'uid_a',
          reactionType: 'love',
        }),
        updatedAt: '2026-12-06T09:40:00.000Z',
      },
    ],
    activeClubMemberUids: ['uid_a', 'uid_c', 'uid_d'],
    ownerUid: 'uid_a',
  });

  assert.equal(grouped['book_1']?.length, 3);
  assert.deepEqual(
    grouped['book_1']?.map((r) => r.reactorNickname),
    ['Clara', 'Bruno', 'Diego']
  );

  // Unread counter
  assert.equal(
    countUnreadSocialReactions(
      [validFeedPayload, friendBookReaction, validClubPayload],
      Date.parse('2026-12-06T09:55:00.000Z')
    ),
    2
  );

  // 3. Rules & blueprint checks
  const rulesText = fs.readFileSync(
    path.resolve(process.cwd(), 'firestore.rules'),
    'utf8'
  );
  assert.match(rulesText, /function isActiveClubMemberUid\(clubId, uid\)/);
  assert.match(rulesText, /function isValidSocialReactionDoc\(data, userId, reactionId\)/);
  assert.match(rulesText, /match \/socialReactions\/\{reactionId\}/);

  const blueprintText = fs.readFileSync(
    path.resolve(process.cwd(), 'firebase-blueprint.json'),
    'utf8'
  );
  assert.match(blueprintText, /"SocialReaction"/);
  assert.match(blueprintText, /\/users\/\{userId\}\/socialReactions\/\{reactionId\}/);

  // 4. SSR: FriendsView shows "Reações recebidas" + own reacted activity card
  const friendsRecipientHtml = renderToStaticMarkup(
    React.createElement(FriendsView, {
      cloudUser: {
        uid: 'uid_a',
        displayName: 'Marina',
        email: 'marina.privado@example.com',
        photoURL: null,
        emailVerified: true,
      },
      playerNickname: 'Marina',
      playerPawnId: 'owl',
      playerColorHex: '#8C6239',
      sharedBooksCount: 1,
      directoryEntry: null,
      privacySettings: { discoverable: true, shareBoardPosition: true },
      friendRequests: [],
      friendships: [
        {
          id: 'uid_a__uid_b',
          pairUids: ['uid_a', 'uid_b'],
          uidA: 'uid_a',
          uidB: 'uid_b',
          nicknameA: 'Marina',
          pawnIdA: 'owl',
          nicknameB: 'Bruno',
          pawnIdB: 'cat',
          createdAt: '2026-02-01T00:00:00.000Z',
        },
      ],
      friendsProgressByUid: {},
      ownSocialReactions: [validFeedPayload, friendBookReaction, validClubPayload],
      unreadSocialReactionsCount: 2,
      ownTrailSummary: {
        currentTile: 45,
        lapsCompleted: 0,
        totalSteps: 44,
        updatedAt: nowIso,
      },
      onMarkReactionsSeen: () => {},
      onOpenBookFromReaction: () => {},
      onUpdatePrivacySettings: async () => {},
      onSignInGoogle: () => {},
      onViewFriendOnBoard: () => {},
      onOpenLibrary: () => {},
      onOpenClubs: () => {},
    })
  );
  assert.equal(formatShortReactionTargetTitle('Avançou para a Casa 1'), 'Casa 1');
  assert.equal(formatShortReactionTargetTitle('Avançou para a Casa 45'), 'Casa 45');
  assert.equal(formatShortReactionTargetTitle('Concluiu "Duna"'), 'Duna');

  assert.match(friendsRecipientHtml, /data-testid="friends-received-reactions"/);
  assert.match(friendsRecipientHtml, />Reações<\/h2>/);
  assert.match(friendsRecipientHtml, /2 novas/);
  assert.match(friendsRecipientHtml, />Vistas<\/button>/);
  assert.doesNotMatch(
    friendsRecipientHtml,
    /Curtidas e reações de amigos e clubes nos seus livros e atividades/
  );
  assert.doesNotMatch(friendsRecipientHtml, /curtiu sua atividade/);
  assert.match(friendsRecipientHtml, /Casa 45/);
  assert.match(friendsRecipientHtml, /Bruno/);
  assert.match(friendsRecipientHtml, /Clara/);
  assert.match(friendsRecipientHtml, /Ver livro/);
  assert.match(friendsRecipientHtml, /data-testid="friends-feed-own-likes-trail:uid_a"/);

  // 5. SSR: Library BookshelfGrid, BookListView, and BookDetailSheet show received reactions
  const sampleBook: Book = {
    id: 'book_1',
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Ficção Científica',
    format: 'book',
    totalPages: 600,
    currentPage: 150,
    status: 'reading',
    rating: 5,
    personalReward: '',
    completionRewardClaimed: false,
    epicRewardClaimed: false,
    sharedWithClub: true,
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: nowIso,
  };
  const bookReactionsMap = { book_1: [friendBookReaction, validClubPayload] };

  const shelfHtml = renderToStaticMarkup(
    React.createElement(BookshelfGrid, {
      books: [sampleBook],
      selectedBookId: null,
      bookReactionsByBookId: bookReactionsMap,
      onSelectBook: () => {},
    })
  );
  assert.match(shelfHtml, /data-testid="book-reactions-badge-book_1"/);
  assert.match(shelfHtml, />2</);

  const listHtml = renderToStaticMarkup(
    React.createElement(BookListView, {
      books: [sampleBook],
      selectedBookId: null,
      bookReactionsByBookId: bookReactionsMap,
      onSelectBook: () => {},
    })
  );
  assert.match(listHtml, /data-testid="book-list-reactions-badge-book_1"/);

  const detailHtml = renderToStaticMarkup(
    React.createElement(BookDetailSheet, {
      book: sampleBook,
      allBooks: [sampleBook],
      epicMissions: [],
      missionHistory: [],
      activeMission: null,
      personalRewards: [],
      rewardLedger: [],
      adventureLog: [],
      bookReactions: [friendBookReaction, validClubPayload],
      isReadingLocked: false,
      hasActiveClub: true,
      activeClubName: 'Clube Lector',
      onClose: () => {},
      onUpdateBook: () => {},
      onCompleteBook: () => {},
      onDeleteBook: () => {},
    })
  );
  assert.match(detailHtml, /data-testid="book-detail-reactions"/);
  assert.match(detailHtml, />Reações<\/h4>/);
  assert.match(detailHtml, /Bruno/);
  assert.match(detailHtml, /Clara/);
  assert.match(detailHtml, /curtiu/);
  assert.match(detailHtml, /quer ler/);
  assert.match(detailHtml, /Amei/);
  assert.match(detailHtml, /Quero!/);
});

test('9. Marking reactions as seen (all or individual) removes them from the notification list while preserving feed cards and bookshelf reactions', () => {
  const baseMs = Date.parse('2026-12-07T12:00:00.000Z');
  const r1: SocialReaction = {
    ...buildSocialReactionPayload({
      targetUid: 'uid_a',
      reactorUid: 'uid_b',
      reactorNickname: 'Bruno',
      reactorPawnId: 'cat',
      reactorColorHex: '#3B82F6',
      targetType: 'feed_activity',
      targetId: 'trail:uid_a',
      targetTitle: 'Avançou para a Casa 45',
      reactionType: 'like',
      sourceContext: 'friends',
    }),
    createdAt: new Date(baseMs - 5 * 60_000).toISOString(),
  };
  const r2: SocialReaction = {
    ...buildSocialReactionPayload({
      targetUid: 'uid_a',
      reactorUid: 'uid_c',
      reactorNickname: 'Clara',
      reactorPawnId: 'fox',
      reactorColorHex: '#D97706',
      targetType: 'friend_book',
      targetId: 'book_1',
      targetTitle: 'Duna',
      reactionType: 'loved',
      sourceContext: 'friends',
    }),
    createdAt: new Date(baseMs - 2 * 60_000).toISOString(),
  };
  // Simulates slight server clock skew (+30s ahead of local Date.now())
  const r3Skewed: SocialReaction = {
    ...buildSocialReactionPayload({
      targetUid: 'uid_a',
      reactorUid: 'uid_d',
      reactorNickname: 'Diego',
      reactorPawnId: 'frog',
      reactorColorHex: '#15803D',
      targetType: 'club_book',
      targetId: 'book_1',
      targetTitle: 'Duna',
      reactionType: 'want_to_read',
      sourceContext: 'club',
      clubId: 'club_abc12345',
    }),
    createdAt: new Date(baseMs + 30_000).toISOString(),
  };

  const allOwnReactions = [r1, r2, r3Skewed];

  // Initially all 3 are unread
  assert.equal(filterUnreadSocialReactions(allOwnReactions, 0).length, 3);
  assert.equal(countUnreadSocialReactions(allOwnReactions, 0), 3);

  // Dismissing one individual reaction removes ONLY that reaction from notifications
  const afterSingleDismiss = filterUnreadSocialReactions(allOwnReactions, 0, [r2.id]);
  assert.deepEqual(
    afterSingleDismiss.map((r) => r.id),
    [r1.id, r3Skewed.id]
  );
  assert.equal(countUnreadSocialReactions(allOwnReactions, 0, [r2.id]), 2);

  // Marking all as seen handles slight clock skew so 0 items remain in notification list
  const seenThreshold = computeMarkAllReactionsSeenMs(allOwnReactions, baseMs);
  assert.ok(seenThreshold >= Date.parse(r3Skewed.createdAt));
  assert.deepEqual(filterUnreadSocialReactions(allOwnReactions, seenThreshold), []);
  assert.equal(countUnreadSocialReactions(allOwnReactions, seenThreshold), 0);

  // A brand new reaction arriving after seenThreshold appears again in notifications
  const r4New: SocialReaction = {
    ...buildSocialReactionPayload({
      targetUid: 'uid_a',
      reactorUid: 'uid_e',
      reactorNickname: 'Eva',
      reactorPawnId: 'owl',
      targetType: 'feed_activity',
      targetId: 'trail:uid_a',
      targetTitle: 'Avançou para a Casa 46',
      reactionType: 'like',
      sourceContext: 'friends',
    }),
    createdAt: new Date(seenThreshold + 5_000).toISOString(),
  };
  const withNew = filterUnreadSocialReactions([...allOwnReactions, r4New], seenThreshold);
  assert.deepEqual(
    withNew.map((r) => r.id),
    [r4New.id]
  );

  // Underlying bookshelf grouping still keeps ALL book reactions even after notifications are seen
  const groupedBooks = groupReceivedBookReactionsByBookId({
    socialReactions: allOwnReactions,
    ownerUid: 'uid_a',
  });
  assert.equal(groupedBooks.book_1.length, 2);

  const sharedFriendsViewProps = {
    cloudUser: {
      uid: 'uid_a',
      displayName: 'Marina',
      email: 'marina@example.com',
      photoURL: null,
      emailVerified: true,
    },
    playerNickname: 'Marina',
    playerPawnId: 'owl' as const,
    playerColorHex: '#8C6239',
    sharedBooksCount: 1,
    directoryEntry: null,
    privacySettings: { discoverable: true, shareBoardPosition: true },
    friendRequests: [],
    friendships: [
      {
        id: 'uid_a__uid_b',
        pairUids: ['uid_a', 'uid_b'] as [string, string],
        uidA: 'uid_a',
        uidB: 'uid_b',
        nicknameA: 'Marina',
        pawnIdA: 'owl' as const,
        nicknameB: 'Bruno',
        pawnIdB: 'cat' as const,
        createdAt: '2026-02-01T00:00:00.000Z',
      },
    ],
    friendsProgressByUid: {},
    ownSocialReactions: allOwnReactions,
    ownTrailSummary: {
      currentTile: 45,
      lapsCompleted: 0,
      totalSteps: 44,
      updatedAt: new Date(baseMs).toISOString(),
    },
    onMarkReactionsSeen: () => {},
    onDismissReaction: () => {},
    onOpenBookFromReaction: () => {},
    onUpdatePrivacySettings: async () => {},
    onSignInGoogle: () => {},
    onViewFriendOnBoard: () => {},
    onOpenLibrary: () => {},
    onOpenClubs: () => {},
  };

  // SSR after dismissing r2 individually: only r1 and r3Skewed appear in notification list, with per-item dismiss button
  const partialHtml = renderToStaticMarkup(
    React.createElement(FriendsView, {
      ...sharedFriendsViewProps,
      unreadSocialReactions: afterSingleDismiss,
      unreadSocialReactionsCount: afterSingleDismiss.length,
    })
  );
  assert.match(partialHtml, /data-testid="friends-received-reactions"/);
  assert.match(partialHtml, /2 novas/);
  assert.match(partialHtml, new RegExp(`data-testid="received-reaction-row-${r1.id}"`));
  assert.match(partialHtml, new RegExp(`data-testid="received-reaction-row-${r3Skewed.id}"`));
  assert.match(partialHtml, new RegExp(`data-testid="dismiss-reaction-${r1.id}"`));
  assert.equal(partialHtml.includes(`received-reaction-row-${r2.id}`), false);

  // SSR after marking all as Vistas: notification list disappears completely, while feed card likes remain intact!
  const allSeenHtml = renderToStaticMarkup(
    React.createElement(FriendsView, {
      ...sharedFriendsViewProps,
      unreadSocialReactions: [],
      unreadSocialReactionsCount: 0,
    })
  );
  assert.equal(allSeenHtml.includes('data-testid="friends-received-reactions"'), false);
  assert.equal(allSeenHtml.includes(`received-reaction-row-${r1.id}`), false);
  // Feed card still preserves the friend's like on Marina's trail card!
  assert.match(allSeenHtml, /data-testid="friends-feed-own-likes-trail:uid_a"/);
});



