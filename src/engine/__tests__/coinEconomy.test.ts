import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  COIN_COSMETIC_CATALOG,
  COIN_REWARDS_CONFIG,
  COIN_SHOP_CONFIG,
  FRIEND_REFERRAL_MAX_FRIENDS,
  FRIEND_REFERRAL_MAX_TOTAL_COINS,
  FRIEND_REFERRAL_MILESTONE_COINS,
  PAWN_DEFAULT_COLOR_METADATA,
  acceptChallengeChest,
  canUseCosmeticForPlan,
  claimChallengeChestReward,
  computeCoinsForReadingSession,
  consumeNextSessionBoostForMission,
  createDefaultCoinWallet,
  creditClubCollectiveChallengeCoins,
  creditCoinsIdempotent,
  creditFriendReferralMilestone,
  evaluateChallengeChestStatus,
  evaluateStreakRescueEligibility,
  findQualifyingReferralSessionMinutes,
  getChallengeChestOperationId,
  getClaimedFriendReferralCoins,
  getClaimedFriendReferralCount,
  getClaimedFriendReferralMilestones,
  getClassicMascotAccessoryCatalog,
  getEquippedAccessoryForPlan,
  getEquippedPawnColorVariants,
  getFriendReferralOperationId,
  getMascotAccessoryCatalog,
  getMundoBruxoAccessoryCatalog,
  getPawnColorCatalog,
  getProtectedStreakDateKeys,
  hasReachedChallengeChest,
  isPremiumExclusiveCosmetic,
  mergeCoinWallets,
  purchaseCoinCosmetic,
  purchaseNextSessionBoost,
  purchaseRouletteReroll,
  purchaseStreakFreeze,
  purchaseStreakRescue24h,
  reconcileCoinWalletWithSave,
  reconcileFriendReferralMilestones,
  resetPawnDefaultColor,
  sanitizeCoinWallet,
  skipChallengeChest,
  toggleEquipCoinCosmetic,
} from '@/src/engine/coinEconomy';
import {
  buildFriendReferralCreatePayload,
  buildFriendReferralQualifyPatch,
  buildReferralInviteUrl,
  buildReferralShareMessage,
  extractReferralCodeFromUrl,
  parseFriendReferralDoc,
  resolveSafePrefillReferralCode,
  summarizeFriendReferrals,
  validateReferralRegistrationInput,
} from '@/src/firebase/referralHelpers';
import { ProfileView } from '@/src/components/ProfileView';
import {
  BOARD_CHALLENGE_CHESTS,
  BOARD_TILES,
  EXPEDITION_BOARD_LENGTH,
} from '@/src/config/gameConfig';
import {
  createDefaultSaveData,
  grantBoardReward,
  markBingoCell,
  mergeLocalAndCloudSaves,
  startNewBingoRound,
  updatePlayerProfile,
} from '@/src/engine/gameEngine';
import {
  computeReadingStreak,
  formatDateKeyPtBr,
  type ArchivedReadingSession,
} from '@/src/engine/readingStreak';
import {
  clearRecolorCachesForTesting,
  getCachedRecoloredMascotSrc,
  getPremiumFallbackSvgPalette,
  remapPixelForPawnVariant,
  rgbToHsl,
  seedRecoloredMascotCache,
} from '@/src/components/mascotColorRecolor';
import {
  DEFAULT_PLAYER_ID,
  clearCachedPlanEntitlement,
  loadCachedPlanEntitlement,
  saveCachedPlanEntitlement,
} from '@/src/storage/persistence';
import type { ActiveMission, Book } from '@/src/types/game';
import {
  canUsePawnColorCustomization,
  canUsePremiumAccessories,
} from '@/src/types/plan';

function makeCompletedMission(params: {
  id: string;
  durationMinutes: 10 | 25 | 40;
  effectiveMinutes?: number;
  completedAt: string;
  isDemoMode?: boolean;
  endedEarlyWithoutReward?: boolean;
}): ActiveMission {
  const effectiveMin = params.effectiveMinutes ?? params.durationMinutes;
  const elapsedMs = effectiveMin * 60_000;
  return {
    id: params.id,
    category: 'free_reading',
    title: `Sessão ${params.id}`,
    prompt: 'Leia com calma',
    durationMinutes: params.durationMinutes,
    rewardSteps: 1,
    status: 'completed',
    createdAt: params.completedAt,
    completedAt: params.completedAt,
    accumulatedElapsedMs: elapsedMs,
    lastResumedAtMs: null,
    isRewardedDaily: true,
    isDemoMode: Boolean(params.isDemoMode),
    endedEarlyWithoutReward: Boolean(params.endedEarlyWithoutReward),
  };
}

function makeArchivedSession(
  id: string,
  dateKey: string,
  minutes = 15
): ArchivedReadingSession {
  return {
    id,
    completedAt: `${dateKey}T15:00:00.000Z`,
    completedTimeZone: 'UTC',
    completedDateKey: dateKey,
    effectiveElapsedMs: minutes * 60_000,
    mode: 'roulette',
    isDemoMode: false,
  };
}

test('computeCoinsForReadingSession awards scaled coins for valid sessions and 0 for Demo or < 10 min', () => {
  const m10 = makeCompletedMission({
    id: 'm10',
    durationMinutes: 10,
    effectiveMinutes: 10,
    completedAt: '2026-05-10T14:00:00.000Z',
  });
  const m25 = makeCompletedMission({
    id: 'm25',
    durationMinutes: 25,
    effectiveMinutes: 25,
    completedAt: '2026-05-10T15:00:00.000Z',
  });
  const m40 = makeCompletedMission({
    id: 'm40',
    durationMinutes: 40,
    effectiveMinutes: 45,
    completedAt: '2026-05-10T16:00:00.000Z',
  });
  const demo = makeCompletedMission({
    id: 'demo',
    durationMinutes: 40,
    effectiveMinutes: 40,
    completedAt: '2026-05-10T17:00:00.000Z',
    isDemoMode: true,
  });
  const shortDiscarded = makeCompletedMission({
    id: 'short',
    durationMinutes: 10,
    effectiveMinutes: 6,
    completedAt: '2026-05-10T18:00:00.000Z',
    endedEarlyWithoutReward: true,
  });

  assert.equal(computeCoinsForReadingSession(m10), 5);
  assert.equal(computeCoinsForReadingSession(m25), 10);
  assert.equal(computeCoinsForReadingSession(m40), 15);
  assert.equal(computeCoinsForReadingSession(demo), 0);
  assert.equal(computeCoinsForReadingSession(shortDiscarded), 0);
});

test('reconcileCoinWalletWithSave idempotently credits sessions, books, Bingo, club challenge, and streak milestones', () => {
  const save = createDefaultSaveData();
  const tz = 'UTC';
  const nowMs = Date.parse('2026-05-10T18:00:00.000Z');

  // 7 consecutive days of valid reading (10 min each on days 4..9, 25 min on day 10)
  const sessions: ActiveMission[] = [
    makeCompletedMission({ id: 's1', durationMinutes: 10, completedAt: '2026-05-04T12:00:00.000Z' }),
    makeCompletedMission({ id: 's2', durationMinutes: 10, completedAt: '2026-05-05T12:00:00.000Z' }),
    makeCompletedMission({ id: 's3', durationMinutes: 10, completedAt: '2026-05-06T12:00:00.000Z' }),
    makeCompletedMission({ id: 's4', durationMinutes: 10, completedAt: '2026-05-07T12:00:00.000Z' }),
    makeCompletedMission({ id: 's5', durationMinutes: 10, completedAt: '2026-05-08T12:00:00.000Z' }),
    makeCompletedMission({ id: 's6', durationMinutes: 10, completedAt: '2026-05-09T12:00:00.000Z' }),
    makeCompletedMission({ id: 's7', durationMinutes: 25, completedAt: '2026-05-10T12:00:00.000Z' }),
    // Demo session must earn 0
    makeCompletedMission({ id: 's_demo', durationMinutes: 40, completedAt: '2026-05-10T13:00:00.000Z', isDemoMode: true }),
  ];

  const completedBook: Book = {
    id: 'book_1',
    title: 'O Nome do Vento',
    author: 'Patrick Rothfuss',
    genre: 'Fantasia',
    totalPages: 656,
    currentPage: 656,
    status: 'completed',
    startedAt: '2026-05-01T10:00:00.000Z',
    completedAt: '2026-05-10T14:00:00.000Z',
    createdAt: '2026-05-01T10:00:00.000Z',
    personalReward: '',
    completionRewardClaimed: true,
    epicRewardClaimed: false,
    format: 'book',
  };

  const populatedSave = {
    ...save,
    missionHistory: sessions,
    books: [completedBook],
    bingo: {
      ...save.bingo,
      completedLineIds: ['row-0', 'col-1'],
      fullCardRewardClaimed: true,
    },
    rewardLedger: [
      {
        id: 'rl_club',
        operationId: 'club_weekly:club_1:2026-W19',
        source: 'club_challenge' as const,
        sourceId: 'club_1',
        title: 'Desafio Semanal do Clube',
        stepsAwarded: 2,
        fromTile: 1,
        toTile: 3,
        createdAt: '2026-05-10T15:00:00.000Z',
      },
    ],
  };

  const initialWallet = createDefaultCoinWallet(populatedSave.profile.id);
  const firstPass = reconcileCoinWalletWithSave({
    wallet: initialWallet,
    saveData: populatedSave,
    timeZone: tz,
    nowMs,
  });

  // Expected coins:
  // Sessions: 6 * 5 + 10 = 40
  // Book: +25
  // Bingo: 2 lines * 10 + full card 30 = 50
  // Club challenge: +20
  // Streak milestones (7d reached): 3d (+15) + 7d (+30) = 45
  // Total = 40 + 25 + 50 + 20 + 45 = 180
  assert.equal(firstPass.coinsEarnedDelta, 180);
  assert.equal(firstPass.nextWallet.balance, 180);

  // Strict idempotency on second reconcile (reload / sync)
  const secondPass = reconcileCoinWalletWithSave({
    wallet: firstPass.nextWallet,
    saveData: populatedSave,
    timeZone: tz,
    nowMs,
  });
  assert.equal(secondPass.coinsEarnedDelta, 0);
  assert.equal(secondPass.nextWallet.balance, 180);

  // Explicit club challenge credit with same operationId must NOT double-credit
  const dupClub = creditClubCollectiveChallengeCoins(secondPass.nextWallet, {
    cycleOperationId: 'club_weekly:club_1:2026-W19',
    challengeLabel: 'Desafio Semanal do Clube',
    isChallengeCompleted: true,
    hasValidContribution: true,
  });
  assert.equal(dupClub.credited, false);
  assert.equal(dupClub.nextWallet.balance, 180);

  // Member without valid contribution receives 0 coins
  const noContribClub = creditClubCollectiveChallengeCoins(secondPass.nextWallet, {
    cycleOperationId: 'club_weekly:club_1:2026-W20',
    challengeLabel: 'Próxima semana',
    isChallengeCompleted: true,
    hasValidContribution: false,
  });
  assert.equal(noContribClub.credited, false);
  assert.equal(noContribClub.amountAwarded, 0);
});

test('Streak milestones 14d (+50) and 30d (+100) credit once per milestone', () => {
  const save = createDefaultSaveData();
  const tz = 'UTC';
  const archived: ArchivedReadingSession[] = [];
  const baseDay = Date.UTC(2026, 4, 1); // May 1, 2026
  for (let i = 0; i < 30; i += 1) {
    const dt = new Date(baseDay + i * 86_400_000).toISOString().slice(0, 10);
    archived.push(makeArchivedSession(`a_${i}`, dt, 15));
  }
  const nowMs = Date.parse('2026-05-30T18:00:00.000Z');
  const wallet = createDefaultCoinWallet(save.profile.id);
  const res = reconcileCoinWalletWithSave({
    wallet,
    saveData: save,
    archivedSessions: archived,
    timeZone: tz,
    nowMs,
  });

  // 3d (+15) + 7d (+30) + 14d (+50) + 30d (+100) = 195
  assert.equal(res.coinsEarnedDelta, 195);
  assert.equal(res.nextWallet.balance, 195);
});

test('Roulette reroll costs 10 coins with NO daily limit while balance suffices', () => {
  let wallet = creditCoinsIdempotent(createDefaultCoinWallet('p1'), {
    operationId: 'seed:50',
    source: 'session',
    amount: 50,
    title: 'Seed',
  }).nextWallet;

  for (let i = 1; i <= 5; i += 1) {
    const res = purchaseRouletteReroll(wallet, {
      operationId: `reroll_${i}`,
    });
    assert.equal(res.ok, true);
    assert.equal(res.coinsSpent, COIN_SHOP_CONFIG.rouletteRerollCost);
    wallet = res.nextWallet;
  }
  assert.equal(wallet.balance, 0);

  // 6th fails due to insufficient coins (not daily cap)
  const failRes = purchaseRouletteReroll(wallet, { operationId: 'reroll_6' });
  assert.equal(failRes.ok, false);
  assert.equal(failRes.coinsSpent, 0);
});

test('Streak Freeze costs 40 coins, caps stock at 2, auto-protects 1 missed day idempotently, and preserves streak', () => {
  let wallet = creditCoinsIdempotent(createDefaultCoinWallet('p1'), {
    operationId: 'seed:150',
    source: 'session',
    amount: 150,
    title: 'Seed',
  }).nextWallet;

  const buy1 = purchaseStreakFreeze(wallet, { operationId: 'frz_1' });
  assert.equal(buy1.ok, true);
  assert.equal(buy1.nextWallet.freezeStock, 1);
  assert.equal(buy1.nextWallet.balance, 110);

  const buy2 = purchaseStreakFreeze(buy1.nextWallet, { operationId: 'frz_2' });
  assert.equal(buy2.ok, true);
  assert.equal(buy2.nextWallet.freezeStock, 2);
  assert.equal(buy2.nextWallet.balance, 70);

  // 3rd purchase blocked by max stock of 2
  const buy3 = purchaseStreakFreeze(buy2.nextWallet, { operationId: 'frz_3' });
  assert.equal(buy3.ok, false);
  assert.equal(buy3.nextWallet.freezeStock, 2);
  assert.equal(buy3.nextWallet.balance, 70);

  // Player read on May 7 and May 8, missed May 9 (yesterday), opens app on May 10
  const save = createDefaultSaveData();
  const archived: ArchivedReadingSession[] = [
    makeArchivedSession('d7', '2026-05-07', 15),
    makeArchivedSession('d8', '2026-05-08', 15),
  ];
  const nowMs = Date.parse('2026-05-10T10:00:00.000Z');

  // Without freeze, streak would be 0 on May 10
  const rawStreak = computeReadingStreak({
    missionHistory: [],
    archivedSessions: archived,
    timeZone: 'UTC',
    nowMs,
  });
  assert.equal(rawStreak.currentStreak, 0);

  // Reconcile auto-consumes 1 freeze for 2026-05-09
  const reconciled = reconcileCoinWalletWithSave({
    wallet: buy2.nextWallet,
    saveData: save,
    archivedSessions: archived,
    timeZone: 'UTC',
    nowMs,
  });
  assert.equal(reconciled.autoFreezeAppliedDateKey, '2026-05-09');
  assert.equal(reconciled.nextWallet.freezeStock, 1);
  assert.deepEqual(reconciled.nextWallet.frozenDateKeys, ['2026-05-09']);

  // Reloading / reconciling again does NOT double-consume the second freeze
  const reconciledAgain = reconcileCoinWalletWithSave({
    wallet: reconciled.nextWallet,
    saveData: save,
    archivedSessions: archived,
    timeZone: 'UTC',
    nowMs,
  });
  assert.equal(reconciledAgain.autoFreezeAppliedDateKey, null);
  assert.equal(reconciledAgain.nextWallet.freezeStock, 1);

  // Protected streak stays alive at 2 real reading days (bridged across May 9)
  const protectedStreak = computeReadingStreak({
    missionHistory: [],
    archivedSessions: archived,
    protectedDateKeys: getProtectedStreakDateKeys(reconciled.nextWallet),
    timeZone: 'UTC',
    nowMs,
  });
  assert.equal(protectedStreak.currentStreak, 2);
  assert.equal(protectedStreak.streakState, 'at_risk_today');
});

test('Next Session Boost (+1 step) costs 25 coins, limits 1/day, and consumes idempotently on valid session', () => {
  let wallet = creditCoinsIdempotent(createDefaultCoinWallet('p1'), {
    operationId: 'seed:100',
    source: 'session',
    amount: 100,
    title: 'Seed',
  }).nextWallet;

  const buy1 = purchaseNextSessionBoost(wallet, { todayKey: '2026-05-10' });
  assert.equal(buy1.ok, true);
  assert.equal(buy1.nextWallet.balance, 75);
  assert.equal(buy1.nextWallet.activeNextSessionBoost, true);

  // Invalid / demo session must NOT consume boost
  const ignoreDemo = consumeNextSessionBoostForMission(buy1.nextWallet, {
    missionId: 'demo_1',
    isValidSession: false,
  });
  assert.equal(ignoreDemo.consumed, false);
  assert.equal(ignoreDemo.nextWallet.activeNextSessionBoost, true);

  // Valid session consumes boost once and grants +1 step
  const consumed = consumeNextSessionBoostForMission(buy1.nextWallet, {
    missionId: 'valid_1',
    isValidSession: true,
  });
  assert.equal(consumed.consumed, true);
  assert.equal(consumed.bonusSteps, 1);
  assert.equal(consumed.nextWallet.activeNextSessionBoost, false);

  // Same-day second purchase is blocked by 1/day limit
  const buySameDay = purchaseNextSessionBoost(consumed.nextWallet, {
    todayKey: '2026-05-10',
  });
  assert.equal(buySameDay.ok, false);

  // Next day purchase succeeds
  const buyNextDay = purchaseNextSessionBoost(consumed.nextWallet, {
    todayKey: '2026-05-11',
  });
  assert.equal(buyNextDay.ok, true);
  assert.equal(buyNextDay.nextWallet.balance, 50);

  // Applying +1 step via grantBoardReward stays compatible with GameSaveData v6
  const save = createDefaultSaveData();
  const grantRes = grantBoardReward(save, {
    operationId: 'coin_boost_step:valid_1',
    source: 'mission',
    sourceId: 'valid_1',
    title: 'Impulso de Moedas (+1 passo)',
    steps: 1,
  });
  assert.equal(grantRes.granted, true);
  assert.equal(grantRes.nextState.board.totalSteps, 1);
  assert.equal(Object.keys(grantRes.nextState).length, 19);
});

test('24h Lightning Streak Rescue costs 60 coins, rescues yesterday break, and enforces 30-day cycle cooldown', () => {
  const wallet = creditCoinsIdempotent(createDefaultCoinWallet('p1'), {
    operationId: 'seed:200',
    source: 'session',
    amount: 200,
    title: 'Seed',
  }).nextWallet;

  // Read May 6, 7, 8 -> missed May 9 -> on May 10 (within 24h window)
  const archived: ArchivedReadingSession[] = [
    makeArchivedSession('d6', '2026-05-06', 15),
    makeArchivedSession('d7', '2026-05-07', 15),
    makeArchivedSession('d8', '2026-05-08', 15),
  ];
  const nowMay10 = Date.parse('2026-05-10T14:00:00.000Z');

  const elig = evaluateStreakRescueEligibility({
    wallet,
    missionHistory: [],
    archivedSessions: archived,
    timeZone: 'UTC',
    nowMs: nowMay10,
  });
  assert.equal(elig.eligible, true);
  assert.equal(elig.targetDateKey, '2026-05-09');
  assert.equal(elig.restoredStreakPreview, 3);

  const rescueRes = purchaseStreakRescue24h(wallet, {
    missionHistory: [],
    archivedSessions: archived,
    timeZone: 'UTC',
    nowMs: nowMay10,
  });
  assert.equal(rescueRes.ok, true);
  assert.equal(rescueRes.coinsSpent, 60);
  assert.equal(rescueRes.rescuedDateKey, '2026-05-09');
  assert.equal(rescueRes.nextWallet.balance, 140);

  // Streak immediately restored to 3
  const restored = computeReadingStreak({
    missionHistory: [],
    archivedSessions: archived,
    protectedDateKeys: getProtectedStreakDateKeys(rescueRes.nextWallet),
    timeZone: 'UTC',
    nowMs: nowMay10,
  });
  assert.equal(restored.currentStreak, 3);

  // 10 days later (May 20) after another break -> blocked by 30-day cycle cooldown
  const archived2: ArchivedReadingSession[] = [
    ...archived,
    makeArchivedSession('d18', '2026-05-18', 15),
  ];
  const eligCooldown = evaluateStreakRescueEligibility({
    wallet: rescueRes.nextWallet,
    missionHistory: [],
    archivedSessions: archived2,
    timeZone: 'UTC',
    nowMs: Date.parse('2026-05-20T14:00:00.000Z'),
  });
  assert.equal(eligCooldown.eligible, false);
  assert.equal(eligCooldown.reason, 'cooldown_30d');
  assert.equal(eligCooldown.cooldownDaysRemaining, 20);
});

test('Selective character color variations catalog matches all 6 characters, costs 30-80 coins, and enforces slot rules', () => {
  // All cosmetics priced between 30 and 80 coins
  for (const item of COIN_COSMETIC_CATALOG) {
    assert.ok(
      item.cost >= 30 && item.cost <= 80,
      `${item.id} cost ${item.cost} outside 30..80 range`
    );
  }

  assert.deepEqual(
    getPawnColorCatalog('owl').map((c) => c.id),
    ['pawn_color_owl_gray', 'pawn_color_owl_pink']
  );
  assert.deepEqual(
    getPawnColorCatalog('fox').map((c) => c.id),
    ['pawn_color_fox_yellow', 'pawn_color_fox_pink']
  );
  assert.deepEqual(
    getPawnColorCatalog('cat').map((c) => c.id),
    ['pawn_color_cat_orange', 'pawn_color_cat_black']
  );
  assert.deepEqual(
    getPawnColorCatalog('frog').map((c) => c.id),
    ['pawn_color_frog_yellow', 'pawn_color_frog_lilac']
  );
  assert.deepEqual(
    getPawnColorCatalog('wolf').map((c) => c.id),
    ['pawn_color_wolf_gray_fur', 'pawn_color_wolf_rose_gold']
  );
  assert.deepEqual(
    getPawnColorCatalog('turtle').map((c) => c.id),
    ['pawn_color_turtle_yellow_shell', 'pawn_color_turtle_rose_gold']
  );

  let wallet = creditCoinsIdempotent(createDefaultCoinWallet('p1'), {
    operationId: 'seed:400',
    source: 'session',
    amount: 400,
    title: 'Seed',
  }).nextWallet;

  // Owl: buying gray then pink replaces primary_color cleanly
  const owlGray = purchaseCoinCosmetic(wallet, 'pawn_color_owl_gray');
  assert.equal(owlGray.ok, true);
  assert.deepEqual(getEquippedPawnColorVariants(owlGray.nextWallet, 'owl'), [
    'pawn_color_owl_gray',
  ]);

  const owlPink = purchaseCoinCosmetic(owlGray.nextWallet, 'pawn_color_owl_pink');
  assert.equal(owlPink.ok, true);
  assert.deepEqual(getEquippedPawnColorVariants(owlPink.nextWallet, 'owl'), [
    'pawn_color_owl_pink',
  ]);

  // Toggling equipped color removes it back to default brown
  const owlReset = toggleEquipCoinCosmetic(
    owlPink.nextWallet,
    'pawn_color_owl_pink'
  );
  assert.deepEqual(getEquippedPawnColorVariants(owlReset, 'owl'), []);

  // Wolf: primary_color (gray fur) + metallic_finish (rose gold) can be equipped simultaneously!
  const wolfGray = purchaseCoinCosmetic(owlReset, 'pawn_color_wolf_gray_fur');
  assert.equal(wolfGray.ok, true);
  const wolfBoth = purchaseCoinCosmetic(
    wolfGray.nextWallet,
    'pawn_color_wolf_rose_gold'
  );
  assert.equal(wolfBoth.ok, true);
  assert.deepEqual(
    getEquippedPawnColorVariants(wolfBoth.nextWallet, 'wolf').sort(),
    ['pawn_color_wolf_gray_fur', 'pawn_color_wolf_rose_gold']
  );

  // Sanitization & merging preserve equipped colors monotonically
  const merged = mergeCoinWallets(
    wolfBoth.nextWallet,
    sanitizeCoinWallet(owlPink.nextWallet, 'p1'),
    'p1'
  );
  assert.equal(merged.ownedCosmeticIds.includes('pawn_color_wolf_rose_gold'), true);
  assert.equal(merged.ownedCosmeticIds.includes('pawn_color_owl_pink'), true);
});

test('remapPixelForPawnVariant selectively alters ONLY approved target color while keeping outlines, eyes, beak/snout, and cheeks intact', () => {
  const outline: [number, number, number] = [32, 24, 16];
  const whiteEye: [number, number, number] = [248, 248, 248];

  // 1. Coruja: brown (136,80,56) changes; outline, white eye, cream face (240,216,168), yellow beak (240,200,80) stay untouched
  const owlBrownGray = remapPixelForPawnVariant(136, 80, 56, 'owl', ['pawn_color_owl_gray']);
  assert.ok(rgbToHsl(...owlBrownGray).s < 0.15, 'owl gray should have low saturation');
  const owlBrownPink = remapPixelForPawnVariant(136, 80, 56, 'owl', ['pawn_color_owl_pink']);
  assert.ok(rgbToHsl(...owlBrownPink).h > 315 || rgbToHsl(...owlBrownPink).h < 10, 'owl pink should be rose hue');
  assert.deepEqual(remapPixelForPawnVariant(...outline, 'owl', ['pawn_color_owl_pink']), outline);
  assert.deepEqual(remapPixelForPawnVariant(...whiteEye, 'owl', ['pawn_color_owl_pink']), whiteEye);
  assert.deepEqual(remapPixelForPawnVariant(240, 216, 168, 'owl', ['pawn_color_owl_pink']), [240, 216, 168]);
  assert.deepEqual(remapPixelForPawnVariant(240, 200, 80, 'owl', ['pawn_color_owl_gray']), [240, 200, 80]);

  // 2. Raposa: orange (216,104,56) changes to yellow/pink; outline, cream muzzle (248,240,208), peach ear (240,184,152) stay untouched
  const foxYellow = remapPixelForPawnVariant(216, 104, 56, 'fox', ['pawn_color_fox_yellow']);
  assert.ok(rgbToHsl(...foxYellow).h >= 38 && rgbToHsl(...foxYellow).h <= 52, 'fox yellow hue');
  const foxPink = remapPixelForPawnVariant(216, 104, 56, 'fox', ['pawn_color_fox_pink']);
  assert.ok(rgbToHsl(...foxPink).h > 320, 'fox pink hue');
  assert.deepEqual(remapPixelForPawnVariant(...outline, 'fox', ['pawn_color_fox_yellow']), outline);
  assert.deepEqual(remapPixelForPawnVariant(248, 240, 208, 'fox', ['pawn_color_fox_yellow']), [248, 240, 208]);
  assert.deepEqual(remapPixelForPawnVariant(240, 184, 152, 'fox', ['pawn_color_fox_pink']), [240, 184, 152]);

  // 3. Gato: slate-gray (96,112,136) changes to orange/black; outline, pink ears/nose (224,168,160), pale muzzle (208,216,208) stay untouched
  const catOrange = remapPixelForPawnVariant(96, 112, 136, 'cat', ['pawn_color_cat_orange']);
  assert.ok(rgbToHsl(...catOrange).h >= 20 && rgbToHsl(...catOrange).h <= 36, 'cat orange hue');
  const catBlack = remapPixelForPawnVariant(96, 112, 136, 'cat', ['pawn_color_cat_black']);
  assert.ok(rgbToHsl(...catBlack).l < 0.3, 'cat black should be dark');
  assert.deepEqual(remapPixelForPawnVariant(...outline, 'cat', ['pawn_color_cat_orange']), outline);
  assert.deepEqual(remapPixelForPawnVariant(224, 168, 160, 'cat', ['pawn_color_cat_orange']), [224, 168, 160]);
  assert.deepEqual(remapPixelForPawnVariant(208, 216, 208, 'cat', ['pawn_color_cat_black']), [208, 216, 208]);

  // 4. Sapo: green (96,152,88) changes to yellow/lilac; outline, white eyes, rosy cheeks (224,152,136) stay untouched
  const frogYellow = remapPixelForPawnVariant(96, 152, 88, 'frog', ['pawn_color_frog_yellow']);
  assert.ok(rgbToHsl(...frogYellow).h >= 40 && rgbToHsl(...frogYellow).h <= 56, 'frog yellow hue');
  const frogLilac = remapPixelForPawnVariant(96, 152, 88, 'frog', ['pawn_color_frog_lilac']);
  assert.ok(rgbToHsl(...frogLilac).h >= 260 && rgbToHsl(...frogLilac).h <= 290, 'frog lilac hue');
  assert.deepEqual(remapPixelForPawnVariant(...outline, 'frog', ['pawn_color_frog_lilac']), outline);
  assert.deepEqual(remapPixelForPawnVariant(...whiteEye, 'frog', ['pawn_color_frog_yellow']), whiteEye);
  assert.deepEqual(remapPixelForPawnVariant(224, 152, 136, 'frog', ['pawn_color_frog_lilac']), [224, 152, 136]);

  // 5. Lobo: rose gold changes ONLY gold (217,145,15); gray fur changes ONLY brown (110,90,75)
  const wolfRoseOnGold = remapPixelForPawnVariant(217, 165, 30, 'wolf', ['pawn_color_wolf_rose_gold']);
  assert.ok(rgbToHsl(...wolfRoseOnGold).h > 330 || rgbToHsl(...wolfRoseOnGold).h < 15, 'wolf rose gold');
  assert.deepEqual(
    remapPixelForPawnVariant(110, 90, 75, 'wolf', ['pawn_color_wolf_rose_gold']),
    [110, 90, 75],
    'rose gold must NOT touch wolf brown fur'
  );
  const wolfGrayOnBrown = remapPixelForPawnVariant(110, 90, 75, 'wolf', ['pawn_color_wolf_gray_fur']);
  assert.ok(rgbToHsl(...wolfGrayOnBrown).s < 0.12, 'wolf gray fur');
  assert.deepEqual(
    remapPixelForPawnVariant(245, 206, 82, 'wolf', ['pawn_color_wolf_gray_fur']),
    [245, 206, 82],
    'gray fur must NOT touch wolf golden finish'
  );

  // 6. Tartaruga: yellow shell changes ONLY blue (28,86,217); rose gold changes ONLY gold (245,206,82); green skin (95,158,120) stays untouched
  const turtleYellowShell = remapPixelForPawnVariant(28, 86, 217, 'turtle', ['pawn_color_turtle_yellow_shell']);
  assert.ok(rgbToHsl(...turtleYellowShell).h >= 38 && rgbToHsl(...turtleYellowShell).h <= 55, 'turtle yellow shell');
  const turtleRoseGold = remapPixelForPawnVariant(245, 206, 82, 'turtle', ['pawn_color_turtle_rose_gold']);
  assert.ok(rgbToHsl(...turtleRoseGold).h > 330 || rgbToHsl(...turtleRoseGold).h < 15, 'turtle rose gold');
  assert.deepEqual(
    remapPixelForPawnVariant(95, 158, 120, 'turtle', [
      'pawn_color_turtle_yellow_shell',
      'pawn_color_turtle_rose_gold',
    ]),
    [95, 158, 120],
    'turtle skin must remain untouched'
  );

  // Fallback SVG palette verification for Wolf & Turtle
  const wolfSvg = getPremiumFallbackSvgPalette('wolf', [
    'pawn_color_wolf_gray_fur',
    'pawn_color_wolf_rose_gold',
  ]);
  assert.equal(wolfSvg.wolfFur, '#858B94');
  assert.equal(wolfSvg.wolfGoldPrimary, '#DF9E9B');

  const turtleSvg = getPremiumFallbackSvgPalette('turtle', [
    'pawn_color_turtle_yellow_shell',
    'pawn_color_turtle_rose_gold',
  ]);
  assert.equal(turtleSvg.turtleShell, '#DFB332');
  assert.equal(turtleSvg.turtleGold, '#E5A6A2');
});

test('Coins system preserves GameSaveData v6 exact 19-key schema and reward config constants', () => {
  const save = createDefaultSaveData();
  assert.equal(save.version, 6);
  assert.equal(Object.keys(save).length, 19);
  assert.equal(COIN_REWARDS_CONFIG.bookCompletionCoins, 25);
  assert.equal(COIN_REWARDS_CONFIG.bingoLineCoins, 10);
  assert.equal(COIN_REWARDS_CONFIG.bingoFullCardCoins, 30);
  assert.equal(COIN_REWARDS_CONFIG.trophyUnlockCoins, 20);
  assert.equal(COIN_REWARDS_CONFIG.clubChallengeCoins, 20);
  assert.equal(COIN_SHOP_CONFIG.rouletteRerollCost, 10);
  assert.equal(COIN_SHOP_CONFIG.streakFreezeCost, 40);
  assert.equal(COIN_SHOP_CONFIG.streakFreezeMaxStock, 2);
  assert.equal(COIN_SHOP_CONFIG.nextSessionBoostCost, 25);
  assert.equal(COIN_SHOP_CONFIG.streakRescue24hCost, 60);
  assert.equal(COIN_SHOP_CONFIG.streakRescueCycleDays, 30);
});

test('Bingo and Trophies award idempotent coins with zero direct board steps (even across new Bingo rounds)', () => {
  let save = createDefaultSaveData('p_bingo_trophy');
  save = {
    ...save,
    bingo: {
      ...save.bingo,
      cells: save.bingo.cells.map((c) => ({ ...c, eligible: true })),
    },
  };

  // Mark all 16 Bingo cells -> 10 lines + 1 full card + 2 Bingo trophies (bingo_line, bingo_master), 0 direct board steps
  for (const cell of save.bingo.cells) {
    const res = markBingoCell(save, cell.id);
    assert.equal(res.stepsEarned, 0);
    save = res.nextState;
  }

  assert.equal(save.board.totalSteps, 0);
  assert.equal(save.bingo.completedLineIds.length, 10);
  assert.equal(save.bingo.fullCardRewardClaimed, true);
  assert.equal(
    save.unlockedTrophies.some((t) => t.trophyId === 'bingo_line'),
    true
  );
  assert.equal(
    save.unlockedTrophies.some((t) => t.trophyId === 'bingo_master'),
    true
  );

  // Start a new Bingo round BEFORE reconciling wallet -> processedOperationIds must still credit all prior round coins once!
  const round2 = startNewBingoRound(save);
  assert.equal(round2.error, undefined);
  const saveRound2 = round2.nextState;

  const expectedCoins =
    10 * COIN_REWARDS_CONFIG.bingoLineCoins +
    COIN_REWARDS_CONFIG.bingoFullCardCoins +
    saveRound2.unlockedTrophies.length * COIN_REWARDS_CONFIG.trophyUnlockCoins;

  const firstRec = reconcileCoinWalletWithSave({
    wallet: createDefaultCoinWallet('p_bingo_trophy'),
    saveData: saveRound2,
    timeZone: 'UTC',
  });
  assert.equal(firstRec.coinsEarnedDelta, expectedCoins);
  assert.equal(firstRec.nextWallet.balance, expectedCoins);

  // Re-reconciling with both old round and new round NEVER duplicates coins
  const secondRec = reconcileCoinWalletWithSave({
    wallet: firstRec.nextWallet,
    saveData: save,
    timeZone: 'UTC',
  });
  assert.equal(secondRec.coinsEarnedDelta, 0);
  assert.equal(secondRec.nextWallet.balance, expectedCoins);

  const thirdRec = reconcileCoinWalletWithSave({
    wallet: secondRec.nextWallet,
    saveData: saveRound2,
    timeZone: 'UTC',
  });
  assert.equal(thirdRec.coinsEarnedDelta, 0);
  assert.equal(thirdRec.nextWallet.balance, expectedCoins);
});

test('resetPawnDefaultColor restores original mascot appearance while preserving owned variants', () => {
  // Verify all 6 mascots expose default appearance metadata
  for (const pawnId of ['owl', 'fox', 'cat', 'frog', 'wolf', 'turtle'] as const) {
    assert.ok(PAWN_DEFAULT_COLOR_METADATA[pawnId].name.length > 0);
    assert.match(PAWN_DEFAULT_COLOR_METADATA[pawnId].swatchHex, /^#[0-9A-Fa-f]{6}$/);
  }

  let wallet = creditCoinsIdempotent(createDefaultCoinWallet('p_reset_color'), {
    operationId: 'seed:200',
    source: 'session',
    amount: 200,
    title: 'Seed',
  }).nextWallet;

  const bought = purchaseCoinCosmetic(wallet, 'pawn_color_turtle_yellow_shell');
  assert.equal(bought.ok, true);
  assert.deepEqual(getEquippedPawnColorVariants(bought.nextWallet, 'turtle'), [
    'pawn_color_turtle_yellow_shell',
  ]);

  const reset = resetPawnDefaultColor(bought.nextWallet, 'turtle');
  assert.deepEqual(getEquippedPawnColorVariants(reset, 'turtle'), []);
  assert.equal(
    reset.ownedCosmeticIds.includes('pawn_color_turtle_yellow_shell'),
    true
  );

  // Calling reset again is a clean no-op
  const resetAgain = resetPawnDefaultColor(reset, 'turtle');
  assert.equal(resetAgain, reset);
});

test('CoinShopModal editorial storefront and ProfileView Perfil/Configurações separation + inline color picker integrity', () => {
  const shopSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/coins/CoinShopModal.tsx'),
    'utf8'
  );
  assert.match(shopSrc, /data-testid="coin-shop-sidebar"/);
  assert.match(shopSrc, /data-testid="coin-shop-nav"/);
  assert.match(shopSrc, /data-testid="coin-shop-vitrine"/);
  assert.match(shopSrc, /data-item-state=\{itemState\}/);
  assert.match(shopSrc, /COIN_REWARDS_CONFIG\.trophyUnlockCoins/);
  // Single scroll container without nested horizontal or backdrop scrollbars — hardened for mobile & desktop
  assert.match(shopSrc, /fixed inset-0 z-50 h-\[100dvh\] max-h-\[100dvh\][\s\S]*overflow-hidden/);
  assert.match(shopSrc, /max-h-\[90dvh\] min-h-0 flex flex-col overflow-hidden/);
  assert.match(shopSrc, /max-h-\[calc\(100dvh-9\.75rem\)\][\s\S]*min-h-0 flex flex-col overflow-hidden/);
  assert.match(shopSrc, /<header className="shrink-0/);
  assert.match(shopSrc, /data-testid="coin-shop-sidebar"\s+className="shrink-0/);
  assert.match(
    shopSrc,
    /data-testid="coin-shop-vitrine"\s+className="flex-1 min-h-0 overflow-y-auto overscroll-contain/
  );
  assert.equal(shopSrc.includes('overflow-x-auto'), false);
  assert.match(shopSrc, /grid grid-cols-4/);
  assert.match(shopSrc, /grid grid-cols-2 lg:grid-cols-4/);
  assert.match(shopSrc, /grid grid-cols-3 sm:grid-cols-6/);
  assert.equal(shopSrc.includes('profile.readerTitle'), false);

  const appSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8'
  );
  // Top coin shortcut and sidebar coin shortcut both open the unified shop screen
  assert.match(appSrc, /<TopNav[\s\S]*onOpenCoinShop=\{\(\) => handleNavigate\('shop'\)\}/);
  assert.match(
    appSrc,
    /<DesktopSidebarNav[\s\S]*onOpenCoinShop=\{\(\) => handleNavigate\('shop'\)\}/
  );

  const profileSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ProfileView.tsx'),
    'utf8'
  );
  assert.match(profileSrc, /data-testid="profile-subnav"/);
  assert.match(profileSrc, /data-testid="profile-tab-perfil"/);
  assert.match(profileSrc, /data-testid="profile-tab-configuracoes"/);
  assert.match(profileSrc, /data-testid="profile-panel-perfil"/);
  assert.match(profileSrc, /data-testid="profile-panel-configuracoes"/);
  assert.match(profileSrc, /data-testid="profile-pawn-appearance-picker"/);
  assert.match(profileSrc, /data-testid="profile-mascot-selector"/);
  assert.match(profileSrc, /Escolher ou mudar seu mascote/);
  assert.match(profileSrc, /data-testid=\{`profile-appearance-default-\$\{pawnId\}`\}/);
  assert.match(profileSrc, /data-testid=\{`profile-buy-color-\$\{item\.id\}`\}/);
  assert.match(profileSrc, /data-testid=\{`profile-equip-color-\$\{item\.id\}`\}/);
  assert.match(profileSrc, /data-testid="profile-plan-badge"/);
  assert.equal(profileSrc.includes('data-testid="profile-open-coin-shop"'), false);
  assert.equal(profileSrc.includes('data-testid="profile-metrics-strip"'), false);
  assert.match(profileSrc, /aria-label="Configurações"/);
  assert.match(profileSrc, /title="Configurações"/);
  // Clean profile without "Título na guilda" or technical hex codes
  assert.equal(profileSrc.includes('Título na guilda'), false);
  assert.equal(profileSrc.includes('profile-reader-title'), false);
  assert.equal(profileSrc.includes('#F5CE52)'), false);
});

test('Compact non-overlapping TopNav header with icon-only CloudSyncBadge and archived Epic Missions UI', () => {
  const topNavSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/TopNav.tsx'),
    'utf8'
  );
  assert.match(topNavSrc, /<CloudSyncBadge[\s\S]*iconOnly/);
  assert.match(topNavSrc, /max-w-\[126px\]/);
  assert.match(topNavSrc, /data-testid="topnav-coin-button"/);

  const syncSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/CloudSyncModals.tsx'),
    'utf8'
  );
  assert.match(syncSrc, /iconOnly\?: boolean/);
  assert.match(syncSrc, /cloud-sync-icon-button/);
  assert.match(syncSrc, /<span className="sr-only">\{meta\.label\}<\/span>/);

  const challengesHubSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ChallengesHubView.tsx'),
    'utf8'
  );
  assert.match(challengesHubSrc, /data-testid="challenges-hub-bingo-only"/);
  assert.equal(challengesHubSrc.includes("onChangeTab('epics')"), false);

  const sidebarSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/DesktopSidebarNav.tsx'),
    'utf8'
  );
  assert.match(sidebarSrc, /Bingo Literário 4×4/);
  assert.equal(sidebarSrc.includes('Bingo 4×4 e Épicas'), false);
  assert.equal(sidebarSrc.includes('profile.readerTitle'), false);

  const sidePanelSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/JourneySidePanel.tsx'),
    'utf8'
  );
  assert.match(sidePanelSrc, /Bingo Literário 4×4/);
  assert.equal(sidePanelSrc.includes("onNavigate('epics')"), false);

  const librarySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/LibraryView.tsx'),
    'utf8'
  );
  assert.equal(librarySrc.includes('Vincular a uma Missão Épica'), false);

  const detailSheetSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/library/BookDetailSheet.tsx'),
    'utf8'
  );
  assert.equal(detailSheetSrc.includes('Missões Épicas vinculadas'), false);

  const celebrationSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/BookCelebrationModal.tsx'),
    'utf8'
  );
  assert.equal(celebrationSrc.includes('Bônus de Missão Épica'), false);
  assert.equal(celebrationSrc.includes('Validar Missão Épica'), false);

  const boardSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/BoardView.tsx'),
    'utf8'
  );
  assert.equal(boardSrc.includes('Tenda Épica'), false);
  assert.equal(boardSrc.includes('Tenda das Missões Épicas'), false);
  assert.equal(boardSrc.includes('profile.readerTitle'), false);

  // GameSaveData v6 schema remains 100% intact (exact 19 keys)
  const freshSave = createDefaultSaveData();
  assert.equal(freshSave.version, 6);
  assert.equal(Object.keys(freshSave).length, 19);
  assert.ok('epicMissions' in freshSave);
  assert.ok('readerTitle' in freshSave.profile);
});

test('Mascot bust accessories replace paid seals with 1-accessory cap, legacy seal sanitization, and zero step or points advantage', () => {
  // Paid seals are removed from the catalog; 13 bust/mascot accessories (6 classic + 7 magic-school, 30..60 coins) replace them
  const legacySeals = COIN_COSMETIC_CATALOG.filter(
    (item) => (item.kind as string) === 'seal'
  );
  assert.equal(legacySeals.length, 0);

  const accessories = getMascotAccessoryCatalog();
  assert.equal(accessories.length, 13);
  for (const acc of accessories) {
    assert.equal(acc.kind, 'accessory');
    assert.ok(acc.cost >= 30 && acc.cost <= 60);
    // Strict trademark-free copy across every accessory name and description
    assert.doesNotMatch(
      `${acc.name} ${acc.description}`,
      /harry|potter|hogwarts|gryffindor|grifin[óo]ria|slytherin|sonserina|ravenclaw|corvinal|hufflepuff|lufa-lufa/i
    );
  }

  // Classic vs Mundo Bruxo catalog split: 6 classic (Free + Premium) + 7 Mundo Bruxo (Premium exclusive)
  const classicAccessories = getClassicMascotAccessoryCatalog();
  const mundoBruxoAccessories = getMundoBruxoAccessoryCatalog();
  assert.equal(classicAccessories.length, 6);
  assert.equal(mundoBruxoAccessories.length, 7);
  assert.equal(canUsePremiumAccessories('free'), false);
  assert.equal(canUsePremiumAccessories('premium'), true);

  for (const acc of classicAccessories) {
    assert.equal(isPremiumExclusiveCosmetic(acc), false);
    assert.equal(canUseCosmeticForPlan(acc, 'free'), true);
    assert.equal(canUseCosmeticForPlan(acc, 'premium'), true);
  }

  // All 7 magic-school inspired accessories are registered in the Mundo Bruxo Premium collection
  const magicSchoolIds = [
    'acc_glasses_round_scholar',
    'acc_tie_house_burgundy_gold',
    'acc_tie_house_emerald_silver',
    'acc_tie_house_sapphire_bronze',
    'acc_tie_house_amber_obsidian',
    'acc_scarf_academy_striped',
    'acc_hat_apprentice',
  ] as const;
  for (const id of magicSchoolIds) {
    const def = mundoBruxoAccessories.find((item) => item.id === id);
    assert.ok(def, `Magic-school accessory ${id} must exist in Mundo Bruxo catalog`);
    assert.equal(def.kind, 'accessory');
    assert.equal(def.collection, 'mundo_bruxo');
    assert.equal(def.requiresPremium, true);
    assert.equal(isPremiumExclusiveCosmetic(def), true);
    assert.equal(canUseCosmeticForPlan(def, 'free'), false);
    assert.equal(canUseCosmeticForPlan(def, 'premium'), true);
  }

  let wallet = creditCoinsIdempotent(createDefaultCoinWallet('p_trail_cosmetics'), {
    operationId: 'seed:trail-cosmetics',
    source: 'session',
    amount: 500,
    title: 'Seed',
  }).nextWallet;

  // Buy & auto-equip first classic bust accessory and editorial frame (available on Free)
  const buyAcc1 = purchaseCoinCosmetic(wallet, 'acc_bowtie_emerald', { planTier: 'free' });
  assert.equal(buyAcc1.ok, true);
  assert.equal(buyAcc1.nextWallet.equippedAccessoryId, 'acc_bowtie_emerald');
  assert.equal(getEquippedAccessoryForPlan(buyAcc1.nextWallet, 'free'), 'acc_bowtie_emerald');

  // Re-purchasing the same accessory is idempotent and does not charge again
  const duplicateBuy = purchaseCoinCosmetic(buyAcc1.nextWallet, 'acc_bowtie_emerald', { planTier: 'free' });
  assert.equal(duplicateBuy.ok, false);
  assert.equal(duplicateBuy.nextWallet.balance, buyAcc1.nextWallet.balance);

  const buyFrame = purchaseCoinCosmetic(buyAcc1.nextWallet, 'frame_royal_edition', { planTier: 'free' });
  assert.equal(buyFrame.ok, true);
  assert.equal(buyFrame.nextWallet.equippedFrameId, 'frame_royal_edition');

  // Buying/equipping a second classic accessory swaps the active bust accessory (max 1 equipped at a time)
  const buyAcc2 = purchaseCoinCosmetic(buyFrame.nextWallet, 'acc_scarf_guild', { planTier: 'free' });
  assert.equal(buyAcc2.ok, true);
  assert.equal(buyAcc2.nextWallet.equippedAccessoryId, 'acc_scarf_guild');
  assert.equal(buyAcc2.nextWallet.equippedFrameId, 'frame_royal_edition');

  // Free user (explicit 'free' OR omitted planTier -> fail-closed) CANNOT buy Mundo Bruxo accessories
  const blockedBuyExplicitFree = purchaseCoinCosmetic(
    buyAcc2.nextWallet,
    'acc_glasses_round_scholar',
    { planTier: 'free' }
  );
  assert.equal(blockedBuyExplicitFree.ok, false);
  assert.equal(blockedBuyExplicitFree.coinsSpent, 0);
  assert.equal(blockedBuyExplicitFree.nextWallet.balance, buyAcc2.nextWallet.balance);
  assert.equal(blockedBuyExplicitFree.nextWallet.equippedAccessoryId, 'acc_scarf_guild');
  assert.equal(
    blockedBuyExplicitFree.nextWallet.ownedCosmeticIds.includes('acc_glasses_round_scholar'),
    false
  );

  const blockedBuyDefaultOmitted = purchaseCoinCosmetic(
    buyAcc2.nextWallet,
    'acc_hat_apprentice'
  );
  assert.equal(blockedBuyDefaultOmitted.ok, false);
  assert.equal(blockedBuyDefaultOmitted.coinsSpent, 0);
  assert.equal(blockedBuyDefaultOmitted.nextWallet.balance, buyAcc2.nextWallet.balance);
  assert.equal(
    blockedBuyDefaultOmitted.nextWallet.ownedCosmeticIds.includes('acc_hat_apprentice'),
    false
  );

  // Premium user CAN purchase Mundo Bruxo accessories with coins, respecting 1-equipped cap & wallet merge
  const buyGlasses = purchaseCoinCosmetic(
    buyAcc2.nextWallet,
    'acc_glasses_round_scholar',
    { planTier: 'premium' }
  );
  assert.equal(buyGlasses.ok, true);
  assert.equal(
    buyGlasses.nextWallet.equippedAccessoryId,
    'acc_glasses_round_scholar'
  );
  assert.equal(
    getEquippedAccessoryForPlan(buyGlasses.nextWallet, 'premium'),
    'acc_glasses_round_scholar'
  );
  // If plan lapses to Free, Premium-only accessory is not rendered as equipped
  assert.equal(getEquippedAccessoryForPlan(buyGlasses.nextWallet, 'free'), null);

  // Free user CANNOT equip a Mundo Bruxo accessory even if already owned, though unequipping it is allowed
  const unequippedPremiumOnFree = toggleEquipCoinCosmetic(
    buyGlasses.nextWallet,
    'acc_glasses_round_scholar',
    { planTier: 'free' }
  );
  assert.equal(unequippedPremiumOnFree.equippedAccessoryId, null);

  const blockedEquipOnFree = toggleEquipCoinCosmetic(
    unequippedPremiumOnFree,
    'acc_glasses_round_scholar',
    { planTier: 'free' }
  );
  assert.equal(blockedEquipOnFree.equippedAccessoryId, null);

  const reEquippedOnPremium = toggleEquipCoinCosmetic(
    unequippedPremiumOnFree,
    'acc_glasses_round_scholar',
    { planTier: 'premium' }
  );
  assert.equal(reEquippedOnPremium.equippedAccessoryId, 'acc_glasses_round_scholar');

  const buyHat = purchaseCoinCosmetic(
    buyGlasses.nextWallet,
    'acc_hat_apprentice',
    { planTier: 'premium' }
  );
  assert.equal(buyHat.ok, true);
  assert.equal(buyHat.nextWallet.equippedAccessoryId, 'acc_hat_apprentice');

  const remoteWallet = purchaseCoinCosmetic(
    buyAcc1.nextWallet,
    'acc_tie_house_sapphire_bronze',
    { planTier: 'premium' }
  ).nextWallet;
  const mergedWallet = mergeCoinWallets(
    buyHat.nextWallet,
    remoteWallet,
    'p_trail_cosmetics'
  );
  assert.equal(
    mergedWallet.ownedCosmeticIds.includes('acc_glasses_round_scholar'),
    true
  );
  assert.equal(
    mergedWallet.ownedCosmeticIds.includes('acc_hat_apprentice'),
    true
  );
  assert.equal(
    mergedWallet.ownedCosmeticIds.includes('acc_tie_house_sapphire_bronze'),
    true
  );

  // Toggling off the active accessory leaves null (0 accessories equipped)
  const unequippedAcc = toggleEquipCoinCosmetic(buyAcc2.nextWallet, 'acc_scarf_guild', { planTier: 'free' });
  assert.equal(unequippedAcc.equippedAccessoryId, null);
  assert.equal(unequippedAcc.equippedFrameId, 'frame_royal_edition');

  // Re-equipping an already owned classic accessory works without spending coins
  const reEquipped = toggleEquipCoinCosmetic(unequippedAcc, 'acc_bowtie_emerald', { planTier: 'free' });
  assert.equal(reEquipped.equippedAccessoryId, 'acc_bowtie_emerald');
  assert.equal(reEquipped.balance, unequippedAcc.balance);

  // Legacy wallets containing removed seal_* IDs sanitize cleanly without crashing
  const legacySanitized = sanitizeCoinWallet(
    {
      ...reEquipped,
      ownedCosmeticIds: ['seal_wax_quill', 'acc_bowtie_emerald', 'frame_royal_edition'],
      equippedSealId: 'seal_wax_quill',
      equippedAccessoryId: 'seal_wax_quill',
    },
    'p_trail_cosmetics'
  );
  assert.equal(legacySanitized.equippedAccessoryId, null);
  assert.equal(legacySanitized.ownedCosmeticIds.includes('acc_bowtie_emerald'), true);
  assert.equal(
    (legacySanitized.ownedCosmeticIds as string[]).includes('seal_wax_quill'),
    false
  );

  // Board progression with equipped cosmetics produces the exact same step gain as unequipped state and preserves GameSaveData v6 19 keys
  const baseSave = createDefaultSaveData();
  assert.equal(baseSave.version, 6);
  assert.equal(Object.keys(baseSave).length, 19);
  const afterReward = grantBoardReward(baseSave, {
    operationId: 'test:trail-cosmetics-neutral',
    source: 'mission',
    sourceId: 'session_1',
    title: 'Sessão teste',
    steps: 2,
  });
  assert.equal(afterReward.nextState.board.totalSteps, baseSave.board.totalSteps + 2);
  assert.equal(Object.keys(afterReward.nextState).length, 19);
  assert.equal(afterReward.nextState.version, 6);
});

test('Mundo Bruxo special shop section and Premium upgrade gating are wired across Shop, App, Profile, and Premium modal', () => {
  const shopSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/coins/CoinShopModal.tsx'),
    'utf8'
  );
  const appSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8'
  );
  const profileSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ProfileView.tsx'),
    'utf8'
  );
  const premiumModalSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PremiumFeatureModal.tsx'),
    'utf8'
  );

  // Shop displays special Mundo Bruxo · Premium showcase + locked Free CTA + classic accessories section
  assert.match(shopSrc, /data-testid="coin-shop-mundo-bruxo-section"/);
  assert.match(shopSrc, /data-testid="coin-shop-mundo-bruxo-badge"/);
  assert.match(shopSrc, /Mundo Bruxo · Premium/);
  assert.match(shopSrc, /data-testid="coin-shop-classic-accessories-section"/);
  assert.match(shopSrc, /data-testid=\{`coin-locked-premium-cosmetic-\$\{item\.id\}`\}/);
  assert.match(shopSrc, /onRequestPremium\?\.\('premium_accessories'/);

  // App gates both buy & equip handlers and passes plan-filtered accessory to MascotColorProvider
  assert.match(appSrc, /canUsePremiumAccessories\(planEntitlement\.tier\)/);
  assert.match(appSrc, /handleOpenPremiumModal\('premium_accessories'/);
  assert.match(
    appSrc,
    /equippedAccessoryId=\{getEquippedAccessoryForPlan\(\s*coinWallet,\s*planEntitlement\.tier\s*\)\}/
  );

  // Profile filters equipped accessory for plan and locks Mundo Bruxo items on Free accounts
  assert.match(
    profileSrc,
    /getEquippedAccessoryForPlan\(\s*coinWallet,\s*planTier\s*\)/
  );
  assert.match(profileSrc, /onRequestPremium\?\.\(\s*'premium_accessories'/);

  // Premium modal renders contextual copy for premium_accessories
  assert.match(premiumModalSrc, /highlightedFeature === 'premium_accessories'/);
});

test('Premium collector mascots (Lobo Encadernador & Tartaruga Astrônoma) receive noble presentation across Selector, Profile, Shop, and Board without hex clutter or step advantage', () => {
  const mascotsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/CharacterMascots.tsx'),
    'utf8'
  );
  const profileSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ProfileView.tsx'),
    'utf8'
  );
  const shopSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/coins/CoinShopModal.tsx'),
    'utf8'
  );

  // Collector-edition presentation in Selector without dimming locked Premium art
  assert.match(mascotsSrc, /data-premium-edition=\{isPremiumChar \? 'collector' : 'standard'\}/);
  assert.match(mascotsSrc, /Edição Especial Premium/);
  assert.equal(mascotsSrc.includes('saturate-75'), false);
  assert.equal(mascotsSrc.includes('border-dashed'), false);

  // Clean editorial trail presence for Premium pawns (compatible with frame pedestal & single seal)
  assert.match(mascotsSrc, /data-testid="board-pawn-premium-base-glint"/);
  assert.match(mascotsSrc, /data-premium-pawn=\{isPremiumChar \? 'true' : 'false'\}/);

  // Profile spotlight & CoinShop storefront showcase Premium collector editions cleanly
  assert.match(profileSrc, /data-testid="profile-premium-mascot-badge"/);
  assert.match(profileSrc, /Lobo Encadernador e Tartaruga Astrônoma/);
  assert.match(shopSrc, /data-testid="coin-color-showcase-stage"/);
  assert.match(shopSrc, /Edição Especial Premium/);

  // Both Premium mascots expose their 2 approved combinable color slots
  const wolfColors = getPawnColorCatalog('wolf');
  const turtleColors = getPawnColorCatalog('turtle');
  assert.equal(wolfColors.length, 2);
  assert.equal(turtleColors.length, 2);
  assert.deepEqual(
    wolfColors.map((c) => c.colorSlot).sort(),
    ['metallic_finish', 'primary_color']
  );
  assert.deepEqual(
    turtleColors.map((c) => c.colorSlot).sort(),
    ['metallic_finish', 'primary_color']
  );

  // Equipping a Premium mascot + both color variants yields identical board step gain to a Free mascot
  const freeSave = createDefaultSaveData();
  const wolfSave = {
    ...createDefaultSaveData(),
    profile: { ...freeSave.profile, pawnId: 'wolf' as const },
  };
  const rewardPayload = {
    operationId: 'test:premium-mascot-neutral',
    source: 'mission' as const,
    sourceId: 'session_neutral',
    title: 'Sessão neutra',
    steps: 3,
  };
  assert.equal(
    grantBoardReward(wolfSave, rewardPayload).nextState.board.totalSteps,
    grantBoardReward(freeSave, rewardPayload).nextState.board.totalSteps
  );
});

test('Character color/appearance variations are strictly restricted to Premium while Free accounts stay blocked without spending coins and accessories remain open', () => {
  assert.equal(canUsePawnColorCustomization('free'), false);
  assert.equal(canUsePawnColorCustomization('premium'), true);

  const fundedWallet = creditCoinsIdempotent(
    createDefaultCoinWallet('p_color_gate'),
    {
      operationId: 'seed:color-gate',
      source: 'session',
      amount: 300,
      title: 'Seed',
    }
  ).nextWallet;

  // 1. Free users CANNOT purchase any pawn_color variation (zero coins spent, wallet unchanged)
  const freeBuyColor = purchaseCoinCosmetic(
    fundedWallet,
    'pawn_color_owl_gray',
    { planTier: 'free' }
  );
  assert.equal(freeBuyColor.ok, false);
  assert.equal(freeBuyColor.coinsSpent, 0);
  assert.equal(freeBuyColor.nextWallet.balance, fundedWallet.balance);
  assert.equal(
    freeBuyColor.nextWallet.ownedCosmeticIds.includes('pawn_color_owl_gray'),
    false
  );
  assert.deepEqual(
    getEquippedPawnColorVariants(freeBuyColor.nextWallet, 'owl', 'free'),
    []
  );

  // 2. Free users CAN still purchase & equip bust accessories and frames normally
  const freeBuyAccessory = purchaseCoinCosmetic(
    fundedWallet,
    'acc_bowtie_emerald',
    { planTier: 'free' }
  );
  assert.equal(freeBuyAccessory.ok, true);
  assert.equal(
    freeBuyAccessory.nextWallet.equippedAccessoryId,
    'acc_bowtie_emerald'
  );

  // 3. Premium users CAN idempotently purchase, equip, swap, and reset approved color variations
  const premiumBuyOwl = purchaseCoinCosmetic(
    fundedWallet,
    'pawn_color_owl_gray',
    { planTier: 'premium' }
  );
  assert.equal(premiumBuyOwl.ok, true);
  assert.ok(premiumBuyOwl.coinsSpent > 0);
  assert.deepEqual(
    getEquippedPawnColorVariants(premiumBuyOwl.nextWallet, 'owl', 'premium'),
    ['pawn_color_owl_gray']
  );

  // Idempotent duplicate buy does not spend extra coins
  const premiumDupBuy = purchaseCoinCosmetic(
    premiumBuyOwl.nextWallet,
    'pawn_color_owl_gray',
    { planTier: 'premium' }
  );
  assert.equal(premiumDupBuy.ok, false);
  assert.equal(premiumDupBuy.coinsSpent, 0);
  assert.equal(
    premiumDupBuy.nextWallet.balance,
    premiumBuyOwl.nextWallet.balance
  );

  // 4. Even if a wallet already has saved colors, Free tier neither exposes nor toggles/resets them,
  // preserving saved state cleanly if Premium is active again later
  assert.deepEqual(
    getEquippedPawnColorVariants(premiumBuyOwl.nextWallet, 'owl', 'free'),
    []
  );
  const freeToggleBlocked = toggleEquipCoinCosmetic(
    premiumBuyOwl.nextWallet,
    'pawn_color_owl_gray',
    { planTier: 'free' }
  );
  assert.strictEqual(freeToggleBlocked, premiumBuyOwl.nextWallet);
  const freeResetBlocked = resetPawnDefaultColor(
    premiumBuyOwl.nextWallet,
    'owl',
    { planTier: 'free' }
  );
  assert.strictEqual(freeResetBlocked, premiumBuyOwl.nextWallet);

  // Premium user toggles and resets normally
  const premiumReset = resetPawnDefaultColor(premiumBuyOwl.nextWallet, 'owl', {
    planTier: 'premium',
  });
  assert.deepEqual(
    getEquippedPawnColorVariants(premiumReset, 'owl', 'premium'),
    []
  );
  const premiumReEquip = toggleEquipCoinCosmetic(
    premiumReset,
    'pawn_color_owl_gray',
    { planTier: 'premium' }
  );
  assert.deepEqual(
    getEquippedPawnColorVariants(premiumReEquip, 'owl', 'premium'),
    ['pawn_color_owl_gray']
  );

  // 5. UI & App wiring safeguards for Free lock + Premium modal trigger (and zero prices)
  const appSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8'
  );
  const shopSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/coins/CoinShopModal.tsx'),
    'utf8'
  );
  const profileSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ProfileView.tsx'),
    'utf8'
  );
  const modalSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PremiumFeatureModal.tsx'),
    'utf8'
  );

  assert.match(appSrc, /canUsePawnColorCustomization\(planEntitlement\.tier\)/);
  assert.match(appSrc, /handleOpenPremiumModal\('pawn_colors'/);
  assert.match(shopSrc, /data-testid="coin-colors-premium-banner"/);
  assert.match(shopSrc, /data-testid=\{`coin-color-premium-lock-\$\{item\.id\}`\}/);
  assert.match(shopSrc, /onRequestPremium\?\.\('pawn_colors'/);
  assert.match(profileSrc, /data-testid="profile-colors-premium-lock-badge"/);
  assert.match(profileSrc, /data-testid=\{`profile-color-premium-lock-\$\{item\.id\}`\}/);
  assert.match(profileSrc, /onRequestPremium\?\.\('pawn_colors'/);
  assert.match(modalSrc, /highlightedFeature === 'pawn_colors'/);
  assert.match(modalSrc, /CREATE_PIX_ENDPOINT/);
  assert.doesNotMatch(shopSrc, /R\$/);
  assert.doesNotMatch(profileSrc, /R\$/);
});

test('24h Lightning Streak Rescue chains prior streak + rescued yesterday + completed today idempotently and shows pre-purchase preview in CoinShopModal', () => {
  const seededWallet = creditCoinsIdempotent(createDefaultCoinWallet('p1'), {
    operationId: 'seed:200',
    source: 'session',
    amount: 200,
    title: 'Seed',
  }).nextWallet;

  // Prior streak: May 6, 7, 8 (3 days) -> missed May 9 -> ALREADY met today's goal on May 10
  const archivedWithToday: ArchivedReadingSession[] = [
    makeArchivedSession('d6', '2026-05-06', 15),
    makeArchivedSession('d7', '2026-05-07', 15),
    makeArchivedSession('d8', '2026-05-08', 15),
    makeArchivedSession('d10', '2026-05-10', 20),
  ];
  const nowMay10 = Date.parse('2026-05-10T18:00:00.000Z');

  // Before rescue: May 9 break resets active streak to 1 (only today), longest stays 3
  const beforeRescue = computeReadingStreak({
    missionHistory: [],
    archivedSessions: archivedWithToday,
    protectedDateKeys: getProtectedStreakDateKeys(seededWallet),
    timeZone: 'UTC',
    nowMs: nowMay10,
  });
  assert.equal(beforeRescue.currentStreak, 1);
  assert.equal(beforeRescue.longestStreak, 3);
  assert.equal(beforeRescue.todayGoalMet, true);

  // Eligibility preview shows exact targetDateKey ('2026-05-09') and continuous restored streak (4)
  const elig = evaluateStreakRescueEligibility({
    wallet: seededWallet,
    missionHistory: [],
    archivedSessions: archivedWithToday,
    timeZone: 'UTC',
    nowMs: nowMay10,
  });
  assert.equal(elig.eligible, true);
  assert.equal(elig.reason, 'eligible');
  assert.equal(elig.targetDateKey, '2026-05-09');
  assert.equal(elig.restoredStreakPreview, 4);
  assert.equal(formatDateKeyPtBr(elig.targetDateKey!), '09/05/2026');

  // Purchase rescue once: spends 60 coins, adds 2026-05-09 to rescuedDateKeys
  const rescueRes = purchaseStreakRescue24h(seededWallet, {
    missionHistory: [],
    archivedSessions: archivedWithToday,
    timeZone: 'UTC',
    nowMs: nowMay10,
  });
  assert.equal(rescueRes.ok, true);
  assert.equal(rescueRes.coinsSpent, 60);
  assert.equal(rescueRes.rescuedDateKey, '2026-05-09');
  assert.equal(rescueRes.nextWallet.balance, 140);
  assert.deepEqual(rescueRes.nextWallet.rescuedDateKeys, ['2026-05-09']);
  assert.equal(rescueRes.nextWallet.lastStreakRescueDateKey, '2026-05-10');

  // After rescue: currentStreak chains May 6,7,8 + rescued May 9 + today May 10 = 4 (no duplicated days)
  const afterRescue = computeReadingStreak({
    missionHistory: [],
    archivedSessions: archivedWithToday,
    protectedDateKeys: getProtectedStreakDateKeys(rescueRes.nextWallet),
    timeZone: 'UTC',
    nowMs: nowMay10,
  });
  assert.equal(afterRescue.currentStreak, 4);
  assert.equal(afterRescue.longestStreak, 4);
  assert.equal(afterRescue.totalCompletedDays, 4);
  assert.equal(afterRescue.streakState, 'completed_today');

  // Idempotency: attempting to rescue the same day a second time is rejected with 0 coins spent
  const duplicateRescue = purchaseStreakRescue24h(rescueRes.nextWallet, {
    missionHistory: [],
    archivedSessions: archivedWithToday,
    timeZone: 'UTC',
    nowMs: nowMay10,
  });
  assert.equal(duplicateRescue.ok, false);
  assert.equal(duplicateRescue.coinsSpent, 0);
  assert.equal(duplicateRescue.nextWallet.balance, 140);
  assert.deepEqual(duplicateRescue.nextWallet.rescuedDateKeys, ['2026-05-09']);

  // Insufficient coins still exposes targetDateKey & restoredStreakPreview for transparent UI preview
  const poorWallet = creditCoinsIdempotent(createDefaultCoinWallet('p2'), {
    operationId: 'seed:35',
    source: 'session',
    amount: 35,
    title: 'Seed',
  }).nextWallet;
  const eligPoor = evaluateStreakRescueEligibility({
    wallet: poorWallet,
    missionHistory: [],
    archivedSessions: archivedWithToday,
    timeZone: 'UTC',
    nowMs: nowMay10,
  });
  assert.equal(eligPoor.eligible, false);
  assert.equal(eligPoor.reason, 'insufficient_coins');
  assert.equal(eligPoor.targetDateKey, '2026-05-09');
  assert.equal(eligPoor.restoredStreakPreview, 4);

  // Midnight crossover bridging yesterday does NOT waste Streak Freeze or 24h Rescue coins
  const walletWithFreeze = purchaseStreakFreeze(seededWallet).nextWallet;
  assert.equal(walletWithFreeze.freezeStock, 1);
  const midnightArchived: ArchivedReadingSession[] = [
    makeArchivedSession('m8', '2026-05-08', 15),
    {
      ...makeArchivedSession('m10_midnight', '2026-05-10', 20),
      startedDateKey: '2026-05-09',
    },
  ];
  const save = createDefaultSaveData();
  const reconciledMidnight = reconcileCoinWalletWithSave({
    wallet: walletWithFreeze,
    saveData: save,
    archivedSessions: midnightArchived,
    timeZone: 'UTC',
    nowMs: nowMay10,
  });
  assert.equal(reconciledMidnight.autoFreezeAppliedDateKey, null);
  assert.equal(reconciledMidnight.nextWallet.freezeStock, 1);

  const rescueOnMidnight = evaluateStreakRescueEligibility({
    wallet: reconciledMidnight.nextWallet,
    missionHistory: [],
    archivedSessions: midnightArchived,
    timeZone: 'UTC',
    nowMs: nowMay10,
  });
  assert.equal(rescueOnMidnight.eligible, false);
  assert.equal(rescueOnMidnight.reason, 'already_active');
  assert.equal(rescueOnMidnight.restoredStreakPreview, 2);

  // CoinShopModal pre-purchase preview markup shows targetDateKey (formatted pt-BR) and restoredStreakPreview
  const shopSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/coins/CoinShopModal.tsx'),
    'utf8'
  );
  assert.match(shopSrc, /data-testid="coin-streak-rescue-preview"/);
  assert.match(shopSrc, /formatDateKeyPtBr\(rescueEligibility\.targetDateKey\)/);
  assert.match(shopSrc, /data-target-date-key=\{rescueEligibility\.targetDateKey \?\? ''\}/);
  assert.match(shopSrc, /data-restored-streak=\{rescueEligibility\.restoredStreakPreview\}/);
});

test('Map Challenge Chests: stay outside 160-tile count, unlock on reach/pass, support optional skip, and credit extra coins idempotently for valid +25 min sessions', () => {
  // 1. Challenge Chests NEVER alter the 160-tile expedition numbering or GameSaveData v6 schema
  assert.equal(BOARD_TILES.length, EXPEDITION_BOARD_LENGTH);
  assert.equal(BOARD_TILES.length, 160);
  assert.equal(BOARD_TILES[0].index, 1);
  assert.equal(BOARD_TILES[159].index, 160);
  assert.ok(BOARD_CHALLENGE_CHESTS.length >= 4);

  const firstChest = BOARD_CHALLENGE_CHESTS[0]; // chest_bosques_1 afterTile=10, 25 min, +20 coins
  const secondChest = BOARD_CHALLENGE_CHESTS[1]; // chest_bosques_2 afterTile=30, 25 min, +25 coins
  assert.equal(firstChest.id, 'chest_bosques_1');
  assert.equal(firstChest.afterTile, 10);
  assert.equal(firstChest.minSessionMinutes, 25);
  assert.equal(firstChest.rewardCoins, 20);

  let save = createDefaultSaveData('chest_tester');
  assert.equal(Object.keys(save).length, 19);
  let wallet = createDefaultCoinWallet(save.profile.id);

  // 2. Before reaching afterTile (Casa 1 and Casa 9): chest is locked and non-interactive
  assert.equal(hasReachedChallengeChest(save.board, firstChest), false);
  const lockedEval = evaluateChallengeChestStatus({
    chest: firstChest,
    wallet,
    board: save.board,
    missionHistory: save.missionHistory,
  });
  assert.equal(lockedEval.reached, false);
  assert.equal(lockedEval.clickable, false);
  assert.equal(lockedEval.status, 'locked');

  const blockedAccept = acceptChallengeChest(wallet, {
    chestId: firstChest.id,
    board: save.board,
    nowMs: Date.parse('2026-05-10T10:00:00.000Z'),
  });
  assert.equal(blockedAccept.ok, false);

  // Advance to Casa 9 (still before Casa 10) -> still locked
  save = { ...save, board: { ...save.board, currentTile: 9, totalSteps: 8 } };
  assert.equal(hasReachedChallengeChest(save.board, firstChest), false);

  // 3. Arriving at Casa 10 unlocks the chest; surpassing to Casa 14 or Lap 2 keeps it unlocked
  save = { ...save, board: { ...save.board, currentTile: 10, totalSteps: 9 } };
  assert.equal(hasReachedChallengeChest(save.board, firstChest), true);
  assert.equal(
    hasReachedChallengeChest({ currentTile: 14, lapsCompleted: 0 }, firstChest),
    true
  );
  assert.equal(
    hasReachedChallengeChest({ currentTile: 2, lapsCompleted: 1 }, secondChest),
    true
  );

  const availEval = evaluateChallengeChestStatus({
    chest: firstChest,
    wallet,
    board: save.board,
    missionHistory: save.missionHistory,
  });
  assert.equal(availEval.reached, true);
  assert.equal(availEval.clickable, true);
  assert.equal(availEval.status, 'available');

  // 4. Optional skip does NOT alter board position/steps and remains reopenable later
  const boardBeforeSkip = { ...save.board };
  const skipRes = skipChallengeChest(wallet, {
    chestId: firstChest.id,
    nowMs: Date.parse('2026-05-10T10:05:00.000Z'),
  });
  assert.equal(skipRes.ok, true);
  wallet = skipRes.nextWallet;
  assert.deepEqual(save.board, boardBeforeSkip);
  const skippedEval = evaluateChallengeChestStatus({
    chest: firstChest,
    wallet,
    board: save.board,
    missionHistory: save.missionHistory,
  });
  assert.equal(skippedEval.status, 'skipped');
  assert.equal(skippedEval.clickable, true);

  // 5. Player decides to accept the optional chest challenge at 10:10 UTC
  const acceptedAtMs = Date.parse('2026-05-10T10:10:00.000Z');
  const acceptRes = acceptChallengeChest(wallet, {
    chestId: firstChest.id,
    board: save.board,
    nowMs: acceptedAtMs,
  });
  assert.equal(acceptRes.ok, true);
  wallet = acceptRes.nextWallet;
  assert.equal(wallet.activeChallengeChestId, firstChest.id);
  assert.equal(
    evaluateChallengeChestStatus({
      chest: firstChest,
      wallet,
      board: save.board,
      missionHistory: save.missionHistory,
    }).status,
    'in_progress'
  );

  // 6. Demo Mode (30 min), discarded (<10 min), short (15 min), and pre-accept (30 min) sessions MUST NOT open chest
  const nonQualifyingMissions: ActiveMission[] = [
    makeCompletedMission({
      id: 'm_demo_30',
      durationMinutes: 25,
      effectiveMinutes: 30,
      completedAt: '2026-05-10T10:45:00.000Z',
      isDemoMode: true,
    }),
    makeCompletedMission({
      id: 'm_short_8',
      durationMinutes: 10,
      effectiveMinutes: 8,
      completedAt: '2026-05-10T10:20:00.000Z',
      endedEarlyWithoutReward: true,
    }),
    makeCompletedMission({
      id: 'm_under_15',
      durationMinutes: 25,
      effectiveMinutes: 15,
      completedAt: '2026-05-10T10:30:00.000Z',
    }),
    makeCompletedMission({
      id: 'm_before_accept_30',
      durationMinutes: 25,
      effectiveMinutes: 30,
      completedAt: '2026-05-10T09:55:00.000Z',
    }),
  ];
  const rejectClaim = claimChallengeChestReward(wallet, {
    chestId: firstChest.id,
    board: save.board,
    missionHistory: nonQualifyingMissions,
    nowMs: Date.parse('2026-05-10T10:50:00.000Z'),
  });
  assert.equal(rejectClaim.opened, false);
  assert.equal(rejectClaim.coinsAwarded, 0);

  // 7. Valid non-demo 25 min reading session completed after acceptance opens chest & credits +20 extra coins
  const valid25Mission = makeCompletedMission({
    id: 'm_valid_25',
    durationMinutes: 25,
    effectiveMinutes: 25,
    completedAt: '2026-05-10T11:00:00.000Z',
  });
  save = {
    ...save,
    missionHistory: [valid25Mission, ...nonQualifyingMissions],
  };
  const reconciled = reconcileCoinWalletWithSave({
    wallet,
    saveData: save,
    timeZone: 'UTC',
    nowMs: Date.parse('2026-05-10T11:01:00.000Z'),
  });
  assert.deepEqual(reconciled.openedChallengeChestIdsDelta, [firstChest.id]);
  assert.ok(
    reconciled.nextWallet.openedChallengeChestIds?.includes(firstChest.id)
  );
  assert.ok(
    reconciled.nextWallet.processedOperationIds.includes(
      getChallengeChestOperationId(firstChest.id)
    )
  );
  assert.equal(reconciled.nextWallet.activeChallengeChestId, null);

  // Verify chest entry awarded exact +20 extra coins (separate from session coins)
  const chestLedgerEntry = reconciled.nextWallet.ledger.find(
    (entry) => entry.operationId === getChallengeChestOperationId(firstChest.id)
  );
  assert.equal(chestLedgerEntry?.source, 'challenge_chest');
  assert.equal(chestLedgerEntry?.amount, firstChest.rewardCoins);

  const balanceAfterOpen = reconciled.nextWallet.balance;

  // 8. Strictly idempotent across reload, re-reconcile, manual re-claim, and wallet merge
  const reReconciled = reconcileCoinWalletWithSave({
    wallet: reconciled.nextWallet,
    saveData: save,
    timeZone: 'UTC',
    nowMs: Date.parse('2026-05-10T11:05:00.000Z'),
  });
  assert.equal(reReconciled.coinsEarnedDelta, 0);
  assert.deepEqual(reReconciled.openedChallengeChestIdsDelta, []);
  assert.equal(reReconciled.nextWallet.balance, balanceAfterOpen);

  const secondClaim = claimChallengeChestReward(reconciled.nextWallet, {
    chestId: firstChest.id,
    board: save.board,
    missionHistory: save.missionHistory,
    nowMs: Date.parse('2026-05-10T11:06:00.000Z'),
  });
  assert.equal(secondClaim.opened, false);
  assert.equal(secondClaim.coinsAwarded, 0);

  const mergedWallet = mergeCoinWallets(
    reconciled.nextWallet,
    createDefaultCoinWallet(save.profile.id),
    save.profile.id
  );
  assert.equal(mergedWallet.balance, balanceAfterOpen);
  assert.ok(mergedWallet.openedChallengeChestIds?.includes(firstChest.id));
  assert.equal(
    evaluateChallengeChestStatus({
      chest: firstChest,
      wallet: mergedWallet,
      board: save.board,
      missionHistory: save.missionHistory,
    }).status,
    'opened'
  );

  // 9. Same session cannot be reused to open another chest even if player reaches Casa 30
  const saveAt30 = {
    ...save,
    board: { ...save.board, currentTile: 30, totalSteps: 29 },
  };
  const acceptSecond = acceptChallengeChest(mergedWallet, {
    chestId: secondChest.id,
    board: saveAt30.board,
    nowMs: Date.parse('2026-05-10T10:15:00.000Z'),
  });
  assert.equal(acceptSecond.ok, true);
  const reuseAttempt = claimChallengeChestReward(acceptSecond.nextWallet, {
    chestId: secondChest.id,
    board: saveAt30.board,
    missionHistory: saveAt30.missionHistory,
    nowMs: Date.parse('2026-05-10T11:10:00.000Z'),
  });
  assert.equal(reuseAttempt.opened, false);
  assert.equal(reuseAttempt.coinsAwarded, 0);

  // 10. UI wiring safeguards in JourneyView, ChallengeChestNode, App, and CoinShopModal
  const journeySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/JourneyView.tsx'),
    'utf8'
  );
  const chestNodeSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/journey/ChallengeChestNode.tsx'),
    'utf8'
  );
  const appSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8'
  );
  assert.match(journeySrc, /<ChallengeChestConnector/);
  assert.match(journeySrc, /<ChallengeChestModal/);
  assert.match(chestNodeSrc, /data-testid=\{`challenge-chest-\$\{chest\.id\}`\}/);
  assert.match(chestNodeSrc, /data-testid="challenge-chest-accept-btn"/);
  assert.match(chestNodeSrc, /data-testid="challenge-chest-skip-btn"/);
  assert.match(appSrc, /onAcceptChallengeChest=\{handleAcceptChallengeChest\}/);
  assert.match(appSrc, /onSkipChallengeChest=\{handleSkipChallengeChest\}/);
  assert.match(appSrc, /onClaimChallengeChest=\{handleClaimChallengeChest\}/);
});

test('Flash-free startup hydration & timestamp-respecting merges preserve latest mascot, color, and accessory without overwriting newer edits', () => {
  const uid = 'uid_flash_free_test';

  // 1. mergeCoinWallets respects updatedAt: newer local edits (including explicit unequip & default color reset) are never overwritten by older state
  let baseWallet = creditCoinsIdempotent(createDefaultCoinWallet(uid), {
    operationId: 'seed:flash-free',
    source: 'session',
    amount: 400,
    title: 'Seed',
    nowIso: '2026-06-01T10:00:00.000Z',
  }).nextWallet;
  baseWallet = purchaseCoinCosmetic(baseWallet, 'acc_glasses_round_scholar', {
    planTier: 'premium',
    nowIso: '2026-06-01T10:01:00.000Z',
  }).nextWallet;
  baseWallet = purchaseCoinCosmetic(baseWallet, 'pawn_color_owl_gray', {
    planTier: 'premium',
    nowIso: '2026-06-01T10:02:00.000Z',
  }).nextWallet;

  // Older snapshot has glasses + gray owl; newer snapshot equips pointed hat + resets owl to default color
  const olderSnapshot = baseWallet;
  let newerSnapshot = purchaseCoinCosmetic(olderSnapshot, 'acc_hat_apprentice', {
    planTier: 'premium',
    nowIso: '2026-06-01T10:05:00.000Z',
  }).nextWallet;
  newerSnapshot = resetPawnDefaultColor(newerSnapshot, 'owl', {
    planTier: 'premium',
    nowIso: '2026-06-01T10:06:00.000Z',
  });

  // Merging (primary=older, secondary=newer) MUST keep newer's hat and default owl (no resurrection of gray owl!)
  const mergedNewerSecondary = mergeCoinWallets(olderSnapshot, newerSnapshot, uid);
  assert.equal(mergedNewerSecondary.equippedAccessoryId, 'acc_hat_apprentice');
  assert.deepEqual(mergedNewerSecondary.equippedPawnColors.owl ?? [], []);

  // Explicitly unequipping accessory in newer snapshot MUST stay null after merge with older snapshot
  const unequippedNewer = toggleEquipCoinCosmetic(
    newerSnapshot,
    'acc_hat_apprentice',
    {
      planTier: 'premium',
      nowIso: '2026-06-01T10:07:00.000Z',
    }
  );
  assert.equal(unequippedNewer.equippedAccessoryId, null);
  const mergedUnequip = mergeCoinWallets(olderSnapshot, unequippedNewer, uid);
  assert.equal(mergedUnequip.equippedAccessoryId, null);

  // Untouched default wallet created later NEVER wipes an existing populated wallet's cosmetics
  const untouchedDefault = createDefaultCoinWallet(uid);
  const mergedWithDefault = mergeCoinWallets(untouchedDefault, olderSnapshot, uid);
  assert.equal(mergedWithDefault.equippedAccessoryId, 'acc_glasses_round_scholar');
  assert.deepEqual(mergedWithDefault.equippedPawnColors.owl, ['pawn_color_owl_gray']);

  // 2. mergeLocalAndCloudSaves preserves newer local mascot pawnId based on profile.updatedAt while preserving GameSaveData v6 19 keys
  const baseSave = grantBoardReward(createDefaultSaveData(uid), {
    operationId: 'seed:flash-free-step',
    source: 'mission',
    sourceId: 's1',
    title: 'Sessão',
    steps: 3,
  }).nextState;
  const olderCloudSave = {
    ...baseSave,
    onboarded: true,
    profile: {
      ...baseSave.profile,
      pawnId: 'owl' as const,
      name: 'Leitor Antigo',
      updatedAt: '2026-06-01T10:00:00.000Z',
    },
  };
  const newerLocalSave = {
    ...updatePlayerProfile(olderCloudSave, {
      pawnId: 'fox',
      name: 'Leitor Atualizado',
    }),
    profile: {
      ...olderCloudSave.profile,
      pawnId: 'fox' as const,
      name: 'Leitor Atualizado',
      updatedAt: '2026-06-01T10:10:00.000Z',
    },
  };
  const mergedNewerLocalMascot = mergeLocalAndCloudSaves(
    olderCloudSave,
    newerLocalSave,
    uid
  );
  assert.equal(mergedNewerLocalMascot.profile.pawnId, 'fox');
  assert.equal(mergedNewerLocalMascot.profile.name, 'Leitor Atualizado');
  assert.equal(mergedNewerLocalMascot.version, 6);
  assert.equal(Object.keys(mergedNewerLocalMascot).length, 19);

  // Conversely, when cloud profile is newer, cloud pawnId wins
  const newerCloudSave = {
    ...olderCloudSave,
    profile: {
      ...olderCloudSave.profile,
      pawnId: 'cat' as const,
      updatedAt: '2026-06-01T10:20:00.000Z',
    },
  };
  const mergedNewerCloudMascot = mergeLocalAndCloudSaves(
    newerCloudSave,
    newerLocalSave,
    uid
  );
  assert.equal(mergedNewerCloudMascot.profile.pawnId, 'cat');

  // 3. Synchronous localStorage plan entitlement & recolor cache hydration (with clean in-memory Storage mock)
  const memStore = new Map<string, string>();
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevLocalStorage = (globalThis as Record<string, unknown>).localStorage;
  const mockStorage = {
    getItem: (k: string) => memStore.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memStore.set(k, String(v));
    },
    removeItem: (k: string) => {
      memStore.delete(k);
    },
    clear: () => memStore.clear(),
    key: (i: number) => Array.from(memStore.keys())[i] ?? null,
    get length() {
      return memStore.size;
    },
  };
  (globalThis as Record<string, unknown>).window = globalThis;
  (globalThis as Record<string, unknown>).localStorage = mockStorage;
  try {
    // Uncached / local_reader strictly defaults to Free
    assert.equal(loadCachedPlanEntitlement(DEFAULT_PLAYER_ID).tier, 'free');
    assert.equal(loadCachedPlanEntitlement(uid).tier, 'free');

    // Verified Premium entitlement caches synchronously & survives reload
    saveCachedPlanEntitlement(uid, {
      tier: 'premium',
      source: 'manual_admin',
      updatedAt: '2026-06-01T10:00:00.000Z',
      note: 'verified',
      updatedByUid: 'admin_1',
      isCreatorOverride: false,
    });
    assert.equal(loadCachedPlanEntitlement(uid).tier, 'premium');

    // Server revocation immediately overwrites cached entitlement back to Free
    saveCachedPlanEntitlement(uid, {
      tier: 'free',
      source: 'default',
      updatedAt: null,
      note: null,
      updatedByUid: null,
      isCreatorOverride: false,
    });
    assert.equal(loadCachedPlanEntitlement(uid).tier, 'free');
    clearCachedPlanEntitlement(uid);

    // Persistent recolor cache hydrates synchronously from localStorage
    const sampleDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    seedRecoloredMascotCache(
      '/mascots/coruja.png',
      'owl',
      ['pawn_color_owl_gray'],
      sampleDataUrl
    );
    const hitBeforeClear = getCachedRecoloredMascotSrc(
      '/mascots/coruja.png',
      'owl',
      ['pawn_color_owl_gray']
    );
    assert.equal(hitBeforeClear, sampleDataUrl);
    clearRecolorCachesForTesting();
    assert.equal(
      getCachedRecoloredMascotSrc('/mascots/coruja.png', 'owl', [
        'pawn_color_owl_gray',
      ]),
      null
    );
  } finally {
    (globalThis as Record<string, unknown>).window = prevWindow;
    (globalThis as Record<string, unknown>).localStorage = prevLocalStorage;
  }

  // 4. Source safeguards across App, CharacterMascots, and FriendsView
  const appSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8'
  );
  const mascotsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/CharacterMascots.tsx'),
    'utf8'
  );
  const friendsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/FriendsView.tsx'),
    'utf8'
  );

  assert.match(appSrc, /loadCachedPlanEntitlement\(saveData\.profile\.id\)/);
  assert.match(appSrc, /saveCachedPlanEntitlement\(cloudUser\.uid, resolved\)/);
  assert.match(appSrc, /localProfileNewerThanCloud/);
  assert.match(
    appSrc,
    /updatePlayerProfile\(prev, safePatch\),\s*\{\s*immediateCloudSync:\s*true\s*\}/
  );
  assert.match(appSrc, /const resolvedClubMembers = useMemo/);
  assert.match(
    mascotsSrc,
    /data-recolor-pending=\{isRecolorPending \? 'true' : undefined\}/
  );
  assert.match(friendsSrc, /actorPawnId:\s*playerPawnId/);
});

test('Friend referral milestones: idempotent 150 + 150 + 200 = 500 coins, exact operationIds, 3-friend cap, and GameSaveData v6 19-key preservation', () => {
  assert.deepEqual(COIN_REWARDS_CONFIG.friendReferralMilestones, {
    1: 150,
    2: 150,
    3: 200,
  });
  assert.deepEqual(FRIEND_REFERRAL_MILESTONE_COINS, {
    1: 150,
    2: 150,
    3: 200,
  });
  assert.equal(FRIEND_REFERRAL_MAX_FRIENDS, 3);
  assert.equal(FRIEND_REFERRAL_MAX_TOTAL_COINS, 500);
  assert.equal(getFriendReferralOperationId(1), 'coin_earn:referral_friend_1');
  assert.equal(getFriendReferralOperationId(2), 'coin_earn:referral_friend_2');
  assert.equal(getFriendReferralOperationId(3), 'coin_earn:referral_friend_3');

  let wallet = createDefaultCoinWallet('referrer_alice');

  // Milestone 1 -> +150 coins
  const m1 = creditFriendReferralMilestone(wallet, 1, {
    friendNickname: 'Bruno',
    nowIso: '2026-08-01T12:00:00.000Z',
  });
  assert.equal(m1.credited, true);
  assert.equal(m1.amountAwarded, 150);
  assert.equal(m1.operationId, 'coin_earn:referral_friend_1');
  assert.equal(m1.nextWallet.balance, 150);
  assert.equal(m1.nextWallet.ledger[0]?.source, 'friend_referral');

  // Repeat milestone 1 -> strictly idempotent (0 extra coins)
  const m1Dup = creditFriendReferralMilestone(m1.nextWallet, 1, {
    friendNickname: 'Bruno',
  });
  assert.equal(m1Dup.credited, false);
  assert.equal(m1Dup.amountAwarded, 0);
  assert.equal(m1Dup.nextWallet.balance, 150);

  // Reconcile 5 qualified friends -> credits ONLY milestones 2 (+150) and 3 (+200), capped at 500 total
  const rec = reconcileFriendReferralMilestones(m1.nextWallet, 5, {
    friendNicknames: ['Bruno', 'Carla', 'Diego', 'Eva', 'Fabio'],
    nowIso: '2026-08-02T12:00:00.000Z',
  });
  assert.deepEqual(rec.newlyCreditedMilestones, [2, 3]);
  assert.equal(rec.totalCoinsAwarded, 350);
  assert.equal(rec.nextWallet.balance, 500);
  assert.equal(rec.nextWallet.totalEarned, 500);
  assert.equal(rec.claimedCount, 3);
  assert.deepEqual(getClaimedFriendReferralMilestones(rec.nextWallet), [1, 2, 3]);
  assert.equal(getClaimedFriendReferralCount(rec.nextWallet), 3);
  assert.equal(getClaimedFriendReferralCoins(rec.nextWallet), 500);

  // Reconcile again & merge across devices -> remains strictly 500
  const recRepeat = reconcileFriendReferralMilestones(rec.nextWallet, 10);
  assert.equal(recRepeat.totalCoinsAwarded, 0);
  assert.equal(recRepeat.nextWallet.balance, 500);
  const merged = mergeCoinWallets(m1.nextWallet, rec.nextWallet, 'referrer_alice');
  assert.equal(merged.balance, 500);
  assert.equal(getClaimedFriendReferralCount(merged), 3);

  // Sanitization preserves 'friend_referral' ledger entries
  const sanitized = sanitizeCoinWallet(merged, 'referrer_alice');
  assert.equal(
    sanitized.ledger.filter((e) => e.source === 'friend_referral').length,
    3
  );

  // Exact 19-key GameSaveData v6 schema remains untouched
  const save = createDefaultSaveData('referrer_alice');
  assert.equal(save.version, 6);
  assert.equal(Object.keys(save).length, 19);
});

test('Friend referral eligibility: strictly requires >= 10 min completed session outside Demo Mode and blocks self-referral', () => {
  const demoSession = makeCompletedMission({
    id: 'm_demo',
    durationMinutes: 10,
    effectiveMinutes: 30,
    completedAt: '2026-08-01T10:30:00.000Z',
    isDemoMode: true,
  });
  const shortSession = makeCompletedMission({
    id: 'm_short',
    durationMinutes: 10,
    effectiveMinutes: 9.5,
    completedAt: '2026-08-01T10:40:00.000Z',
    isDemoMode: false,
  });
  const runningSession: ActiveMission = {
    ...makeCompletedMission({
      id: 'm_running',
      durationMinutes: 10,
      effectiveMinutes: 15,
      completedAt: '2026-08-01T10:55:00.000Z',
      isDemoMode: false,
    }),
    status: 'running',
  };
  const validSession = makeCompletedMission({
    id: 'm_valid',
    durationMinutes: 10,
    effectiveMinutes: 12,
    completedAt: '2026-08-01T11:10:00.000Z',
    isDemoMode: false,
  });

  assert.equal(
    findQualifyingReferralSessionMinutes([demoSession, shortSession, runningSession]),
    null
  );
  assert.equal(
    findQualifyingReferralSessionMinutes([demoSession, shortSession, validSession]),
    12
  );

  // Anti-self-referral validation
  const selfAttempt = validateReferralRegistrationInput({
    referredUid: 'uid_same',
    referrerUid: 'uid_same',
    referralCode: 'LD-ABCD-1234',
  });
  assert.equal(selfAttempt.ok, false);

  const invalidCodeAttempt = validateReferralRegistrationInput({
    referredUid: 'uid_bob',
    referrerUid: 'uid_alice',
    referralCode: 'bad',
  });
  assert.equal(invalidCodeAttempt.ok, false);

  // Valid create payload starts strictly 'linked' with zero premature qualification
  const createPayload = buildFriendReferralCreatePayload({
    referredUid: 'uid_bob',
    referrerUid: 'uid_alice',
    referralCode: 'ld-abcd-1234',
    referredNickname: '  Bruno Leitor  ',
  });
  assert.deepEqual(createPayload, {
    referredUid: 'uid_bob',
    referrerUid: 'uid_alice',
    referralCode: 'LD-ABCD-1234',
    referredNickname: 'Bruno Leitor',
    status: 'linked',
    qualifyingMinutes: 0,
    qualifiedAt: null,
  });

  // Qualify patch rejects < 10 min and clamps >= 10 min
  assert.throws(() => buildFriendReferralQualifyPatch(9));
  assert.deepEqual(buildFriendReferralQualifyPatch(10), {
    status: 'qualified',
    qualifyingMinutes: 10,
  });
  assert.deepEqual(buildFriendReferralQualifyPatch(2000), {
    status: 'qualified',
    qualifyingMinutes: 1440,
  });

  // Parsing & summarizing records filters self-referrals and separates qualified vs pending
  const parsedQualified = parseFriendReferralDoc('uid_bob', {
    ...createPayload,
    status: 'qualified',
    qualifyingMinutes: 18,
    qualifiedAt: '2026-08-01T11:00:00.000Z',
    createdAt: '2026-08-01T10:00:00.000Z',
    updatedAt: '2026-08-01T11:00:00.000Z',
  });
  const parsedPending = parseFriendReferralDoc('uid_carla', {
    referredUid: 'uid_carla',
    referrerUid: 'uid_alice',
    referralCode: 'LD-ABCD-1234',
    referredNickname: 'Carla',
    status: 'linked',
    qualifyingMinutes: 0,
    qualifiedAt: null,
    createdAt: '2026-08-01T10:00:00.000Z',
    updatedAt: '2026-08-01T10:00:00.000Z',
  });
  assert.ok(parsedQualified && parsedPending);
  assert.equal(
    parseFriendReferralDoc('uid_alice', {
      ...createPayload,
      referredUid: 'uid_alice',
      referrerUid: 'uid_alice',
    }),
    null
  );
  const summary = summarizeFriendReferrals([parsedQualified, parsedPending]);
  assert.equal(summary.qualifiedCount, 1);
  assert.equal(summary.pendingCount, 1);
  assert.deepEqual(summary.qualifiedNicknames, ['Bruno Leitor']);

  const inviteUrlA = buildReferralInviteUrl(
    'ld-abcd-1234',
    'https://lendora.app/?foo=bar#section'
  );
  const inviteUrlB = buildReferralInviteUrl(
    'LD-ABCD-1234',
    'https://lendora.app/'
  );
  assert.equal(inviteUrlA, 'https://lendora.app/?ref=LD-ABCD-1234');
  assert.equal(inviteUrlA, inviteUrlB);
  assert.equal(extractReferralCodeFromUrl(inviteUrlA), 'LD-ABCD-1234');
  assert.equal(
    extractReferralCodeFromUrl('https://lendora.app/?ref=bad'),
    null
  );

  // Safe prefill allows valid external referral code and strictly blocks self-referral
  assert.equal(
    resolveSafePrefillReferralCode('LD-ABCD-1234', 'LD-WXYZ-9876'),
    'LD-ABCD-1234'
  );
  assert.equal(
    resolveSafePrefillReferralCode('LD-ABCD-1234', 'LD-ABCD-1234'),
    ''
  );

  const shareMsg = buildReferralShareMessage('LD-ABCD-1234', 'https://lendora.app');
  assert.match(shareMsg, /LD-ABCD-1234/);
  assert.match(shareMsg, /https:\/\/lendora\.app\/\?ref=LD-ABCD-1234/);
  assert.match(shareMsg, /Perfil/);
});

test('Friend referral architecture & ProfileView placement: bottom of ProfileView, removed from CoinShopModal, stable invite link even after 500 coins, strictly on-demand, and 19-key v6 intact', () => {
  const serviceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/firebase/referralService.ts'),
    'utf8'
  );
  // Zero real-time listeners or background timers
  assert.equal(/\bonSnapshot\b/.test(serviceSrc), false);
  assert.equal(/\bsetInterval\b/.test(serviceSrc), false);
  assert.equal(/users\/.*saveData/.test(serviceSrc), false);
  assert.match(serviceSrc, /limit\(FRIEND_REFERRAL_QUERY_LIMIT\)/);
  assert.match(serviceSrc, /where\('referrerUid', '==', referrerUid\)/);

  const rulesSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'firestore.rules'),
    'utf8'
  );
  assert.match(rulesSrc, /function isValidFriendReferralDoc\(data, referredUid\)/);
  assert.match(rulesSrc, /match \/friendReferrals\/\{referredUid\}/);
  assert.match(rulesSrc, /data\.referrerUid != referredUid/);
  assert.match(rulesSrc, /request\.resource\.data\.referrerUid != request\.auth\.uid/);
  assert.match(rulesSrc, /request\.resource\.data\.status == 'linked'/);
  assert.match(rulesSrc, /request\.resource\.data\.qualifyingMinutes >= 10/);
  assert.match(rulesSrc, /request\.query\.limit != null\s+&& request\.query\.limit <= 10/);
  assert.match(rulesSrc, /match \/users\/\{userId\}\s*\{\s*allow get: if isOwner\(userId\);/);

  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
  );
  assert.ok(blueprint.entities.FriendReferral);
  assert.ok(blueprint.firestore['/friendReferrals/{referredUid}']);

  // Removed from CoinShopModal
  const modalSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/coins/CoinShopModal.tsx'),
    'utf8'
  );
  assert.equal(modalSrc.includes('coin-referral-section'), false);
  assert.equal(modalSrc.includes('coin-referral-check-btn'), false);
  assert.equal(modalSrc.includes('coin-referral-redeem-box'), false);

  // Strictly on-demand inside ProfileView (never called in useEffect or interval)
  const profileSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ProfileView.tsx'),
    'utf8'
  );
  assert.match(profileSrc, /data-testid="profile-referral-section"/);
  assert.match(profileSrc, /data-testid="profile-referral-check-btn"/);
  assert.match(profileSrc, /onClick=\{\(\) => onCheckReferrals\?\.\(\)\}/);
  assert.equal(/useEffect\([\s\S]{0,160}onCheckReferrals/.test(profileSrc), false);

  // Component SSR render test: referral block appears at the bottom of ProfileView
  const save = createDefaultSaveData('u_ref_profile');
  assert.equal(save.version, 6);
  assert.equal(Object.keys(save).length, 19);

  // Even after all 3 milestones (500 coins) are claimed, code + invite link stay identical and visible
  const fullWallet = reconcileFriendReferralMilestones(
    createDefaultCoinWallet('u_ref_profile'),
    3
  ).nextWallet;
  assert.equal(fullWallet.balance, 500);

  const stableCode = 'LD-ALIC-2026';
  const stableInviteUrl = buildReferralInviteUrl(stableCode, 'https://lendora.app');

  const htmlWithExternalPrefill = renderToStaticMarkup(
    React.createElement(ProfileView, {
      saveData: save,
      hasActiveMission: false,
      hasPreDemoBackup: false,
      cloudUser: {
        uid: 'u_ref_profile',
        displayName: 'Alice',
        email: 'alice@example.com',
        photoURL: null,
        emailVerified: true,
      },
      cloudStatus: 'synced',
      cloudError: null,
      cloudRevision: 2,
      cloudMigratedFromLocal: false,
      lastSyncedAt: '2026-08-02T12:00:00.000Z',
      authBusy: false,
      showRedirectFallback: false,
      onSignInGoogle: () => {},
      onSignInGoogleRedirect: () => {},
      onSignOutGoogle: () => {},
      onRetryCloudSync: () => {},
      onReloadFromCloud: () => {},
      onOpenCloudImport: () => {},
      onUpdateProfile: () => {},
      onRestorePreDemo: () => {},
      onImportSave: () => true,
      onResetAdventure: () => {},
      coinWallet: fullWallet,
      ownReferralCode: stableCode,
      ownReferralInviteUrl: stableInviteUrl,
      initialReferralCode: 'LD-FRND-7788',
      onCheckReferrals: () => {},
      onRegisterReferralCode: async () => ({ ok: true, message: 'OK' }),
      onCopyReferralCode: () => {},
      onCopyReferralLink: () => {},
      onShareReferralCode: () => {},
    })
  );

  const saveButtonPos = htmlWithExternalPrefill.indexOf('data-testid="profile-save-identity"');
  const referralSectionPos = htmlWithExternalPrefill.indexOf('data-testid="profile-referral-section"');
  assert.ok(saveButtonPos > 0, 'ProfileView should render Salvar Perfil button');
  assert.ok(referralSectionPos > saveButtonPos, 'Referral section must appear at the end of ProfileView, after Salvar Perfil');
  assert.match(htmlWithExternalPrefill, /Indique amigos leitores/);
  assert.match(htmlWithExternalPrefill, /150 \+ 150 \+ 200/);
  assert.match(htmlWithExternalPrefill, /500\/500/);
  assert.match(htmlWithExternalPrefill, /LD-ALIC-2026/);
  assert.match(htmlWithExternalPrefill, /https:\/\/lendora\.app\/\?ref=LD-ALIC-2026/);
  assert.match(htmlWithExternalPrefill, /data-testid="profile-referral-check-btn"/);
  assert.match(htmlWithExternalPrefill, /Veio por indicação\? Vincule o código do seu amigo:/);
  assert.equal(htmlWithExternalPrefill.includes('sem moedas antecipadas'), false);
  // External referral code from invite link is safely pre-filled
  assert.match(htmlWithExternalPrefill, /value="LD-FRND-7788"/);

  // Self-referral prefill via own invite link is strictly blocked in ProfileView
  const htmlWithSelfPrefill = renderToStaticMarkup(
    React.createElement(ProfileView, {
      saveData: save,
      hasActiveMission: false,
      hasPreDemoBackup: false,
      cloudUser: {
        uid: 'u_ref_profile',
        displayName: 'Alice',
        email: 'alice@example.com',
        photoURL: null,
        emailVerified: true,
      },
      cloudStatus: 'synced',
      cloudError: null,
      cloudRevision: 2,
      cloudMigratedFromLocal: false,
      lastSyncedAt: '2026-08-02T12:00:00.000Z',
      authBusy: false,
      showRedirectFallback: false,
      onSignInGoogle: () => {},
      onSignInGoogleRedirect: () => {},
      onSignOutGoogle: () => {},
      onRetryCloudSync: () => {},
      onReloadFromCloud: () => {},
      onOpenCloudImport: () => {},
      onUpdateProfile: () => {},
      onRestorePreDemo: () => {},
      onImportSave: () => true,
      onResetAdventure: () => {},
      coinWallet: createDefaultCoinWallet('u_ref_profile'),
      ownReferralCode: stableCode,
      ownReferralInviteUrl: stableInviteUrl,
      initialReferralCode: stableCode,
      onCheckReferrals: () => {},
      onRegisterReferralCode: async () => ({ ok: false, message: 'Self blocked' }),
    })
  );
  assert.equal(
    htmlWithSelfPrefill.includes(`value="${stableCode}"`),
    false,
    'Own referral code must never be pre-filled into the referred-friend input'
  );
});







