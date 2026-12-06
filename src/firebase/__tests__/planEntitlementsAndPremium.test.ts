import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_PAWNS,
  ALL_PAWN_IDS,
  FREE_PAWN_IDS,
  PAWNS,
  PREMIUM_PAWNS,
  PREMIUM_PAWN_IDS,
  getPawnDefinition,
  isPremiumPawnId,
} from '@/src/config/gameConfig';
import {
  FREE_MAX_CLUBS,
  PREMIUM_MAX_EXTERNAL_CLUBS,
  PREMIUM_MAX_OWN_CLUBS,
  PREMIUM_MAX_TOTAL_CLUBS,
  PREMIUM_WHATSAPP_BASE_URL,
  PREMIUM_WHATSAPP_DISPLAY,
  buildPremiumRequestMessage,
  buildPremiumWhatsAppUrl,
  canUserUseMultiClub,
  createDefaultFreeEntitlement,
  evaluateClubSlotEligibility,
  isPawnUnlockedForPlan,
  isPremiumPawn,
  resolveUserPlanEntitlement,
  sanitizePawnIdForPlan,
} from '@/src/types/plan';
import { MULTI_CLUB_CREATOR_UID } from '@/src/types/club';
import { canUserAddAnotherClub } from '@/src/firebase/clubService';
import { auditFirestoreUserDocRules } from '@/src/firebase/cloudSyncDiagnostics';
import {
  completeOnboarding,
  createDefaultSaveData,
  updatePlayerProfile,
} from '@/src/engine/gameEngine';
import { sanitizeGameSaveForCloud } from '@/src/firebase/payloadSanitizer';

test('plan resolution defaults unmarked, offline, null, or invalid accounts strictly to free', () => {
  assert.equal(createDefaultFreeEntitlement().tier, 'free');
  assert.equal(resolveUserPlanEntitlement(null, null).tier, 'free');
  assert.equal(resolveUserPlanEntitlement(undefined, undefined).tier, 'free');
  assert.equal(resolveUserPlanEntitlement('reader-free-1', null).tier, 'free');
  assert.equal(
    resolveUserPlanEntitlement('reader-free-1', {
      uid: 'reader-free-1',
      tier: 'free',
      source: 'manual_admin',
    }).tier,
    'free'
  );
  // Malformed or unknown tier fails closed to free
  assert.equal(
    resolveUserPlanEntitlement('reader-free-1', {
      uid: 'reader-free-1',
      tier: 'vip_hack',
      source: 'manual_admin',
    }).tier,
    'free'
  );
  assert.equal(PREMIUM_WHATSAPP_DISPLAY, '+55 31 99202-6435');
  assert.equal(PREMIUM_WHATSAPP_BASE_URL, 'https://wa.me/5531992026435');
});

test('Premium manual request uses WhatsApp link with account UID and omits admin email and prices', () => {
  const withAccountMsg = buildPremiumRequestMessage({
    uid: 'reader-uid-99',
    displayName: 'Clara Leitora',
  });
  assert.match(withAccountMsg, /contribuir/i);
  assert.match(withAccountMsg, /UID: reader-uid-99/);
  assert.match(withAccountMsg, /Clara Leitora/);
  assert.doesNotMatch(withAccountMsg, /@/);
  assert.doesNotMatch(withAccountMsg, /R\$|\d+,\d{2}/);

  const withAccountUrl = buildPremiumWhatsAppUrl({
    uid: 'reader-uid-99',
    displayName: 'Clara Leitora',
  });
  assert.ok(withAccountUrl.startsWith('https://wa.me/5531992026435?text='));
  assert.ok(decodeURIComponent(withAccountUrl).includes('UID: reader-uid-99'));

  const withoutAccountUrl = buildPremiumWhatsAppUrl(null);
  assert.ok(withoutAccountUrl.startsWith('https://wa.me/5531992026435?text='));
  assert.match(decodeURIComponent(withoutAccountUrl), /contribuir/i);

  const modalPath = path.resolve(
    process.cwd(),
    'src/components/PremiumFeatureModal.tsx'
  );
  const modalSrc = fs.readFileSync(modalPath, 'utf8');
  assert.doesNotMatch(modalSrc, /jalfsouza@gmail\.com/);
  assert.doesNotMatch(modalSrc, /PREMIUM_ADMIN_CONTACT_EMAIL/);
  assert.match(modalSrc, /CREATE_PIX_ENDPOINT/);
  assert.match(modalSrc, /PREMIUM_WHATSAPP_DISPLAY/);
  assert.match(modalSrc, /buildPremiumWhatsAppUrl/);
  assert.match(modalSrc, /Copiar dados para solicitação/);
  assert.match(modalSrc, /contribui financeiramente/i);
  assert.match(modalSrc, /data-testid="premium-benefits-list"/);
  assert.match(modalSrc, /Lobo Encadernador/);
  assert.match(modalSrc, /Tartaruga Astrônoma/);
  assert.match(modalSrc, /1 clube próprio \+ 1[\s\S]*clube de outro usuário/);
  assert.match(modalSrc, /data-testid="premium-manual-details"/);
  assert.doesNotMatch(modalSrc, /<details[^>]*\bopen\b/);
});

test('plan resolution grants premium for manual admin entitlement and creator override', () => {
  const manual = resolveUserPlanEntitlement('reader-premium-1', {
    uid: 'reader-premium-1',
    tier: 'premium',
    source: 'manual_admin',
    note: 'Apoiador beta',
    updatedByUid: MULTI_CLUB_CREATOR_UID,
    updatedAt: '2026-11-30T10:00:00.000Z',
  });
  assert.equal(manual.tier, 'premium');
  assert.equal(manual.source, 'manual_admin');
  assert.equal(manual.note, 'Apoiador beta');
  assert.equal(manual.isCreatorOverride, false);

  const creator = resolveUserPlanEntitlement(MULTI_CLUB_CREATOR_UID, null);
  assert.equal(creator.tier, 'premium');
  assert.equal(creator.source, 'creator_override');
  assert.equal(creator.isCreatorOverride, true);
});

test('2 new Premium-exclusive characters preserve Free PAWNS and have distinct cosmetic metadata', () => {
  // Backwards-compatible Free PAWNS roster stays intact (4 classic characters)
  assert.deepEqual(
    PAWNS.map((p) => p.id),
    ['owl', 'fox', 'cat', 'frog']
  );
  assert.deepEqual(FREE_PAWN_IDS, ['owl', 'fox', 'cat', 'frog']);
  assert.deepEqual(PREMIUM_PAWN_IDS, ['wolf', 'turtle']);
  assert.deepEqual(ALL_PAWN_IDS, ['owl', 'fox', 'cat', 'frog', 'wolf', 'turtle']);
  assert.equal(ALL_PAWNS.length, 6);
  assert.equal(PREMIUM_PAWNS.length, 2);

  const wolf = getPawnDefinition('wolf');
  const turtle = getPawnDefinition('turtle');
  assert.equal(wolf.name, 'Lobo Encadernador');
  assert.equal(wolf.tier, 'premium');
  assert.equal(turtle.name, 'Tartaruga Astrônoma');
  assert.equal(turtle.tier, 'premium');

  // Cosmetic identity only: no extra steps or hidden gameplay stat multipliers
  assert.equal('stepBonus' in wolf, false);
  assert.equal('stepBonus' in turtle, false);

  for (const freeId of FREE_PAWN_IDS) {
    assert.equal(isPremiumPawn(freeId), false);
    assert.equal(isPremiumPawnId(freeId), false);
    assert.equal(isPawnUnlockedForPlan(freeId, 'free'), true);
    assert.equal(isPawnUnlockedForPlan(freeId, 'premium'), true);
  }

  for (const premId of PREMIUM_PAWN_IDS) {
    assert.equal(isPremiumPawn(premId), true);
    assert.equal(isPremiumPawnId(premId), true);
    assert.equal(isPawnUnlockedForPlan(premId, 'free'), false);
    assert.equal(isPawnUnlockedForPlan(premId, 'premium'), true);
  }

  // Free users cannot persist Premium pawns via sanitization
  assert.equal(sanitizePawnIdForPlan('wolf', 'free'), 'owl');
  assert.equal(sanitizePawnIdForPlan('turtle', 'free', 'fox'), 'fox');
  assert.equal(sanitizePawnIdForPlan('wolf', 'premium'), 'wolf');
  assert.equal(sanitizePawnIdForPlan('turtle', 'premium'), 'turtle');
});

test('GameSaveData v6 exact 19-key schema and cloud rule audit reject locked Premium pawns for Free users', () => {
  const base = createDefaultSaveData('reader-free-2');
  assert.equal(Object.keys(base).length, 19);
  assert.equal(base.version, 6);

  const onboarded = completeOnboarding(base, {
    name: 'Leitor Teste',
    readerTitle: 'Viajante de Páginas',
    pawnId: 'owl',
  });
  const withWolf = updatePlayerProfile(onboarded, { pawnId: 'wolf' });
  assert.equal(Object.keys(withWolf).length, 19);
  assert.equal(withWolf.profile.pawnId, 'wolf');

  const sanitized = sanitizeGameSaveForCloud(withWolf, 'reader-free-2');
  assert.equal(Object.keys(sanitized).length, 19);
  assert.equal(sanitized.profile.pawnId, 'wolf');

  const nowTs = { seconds: 1700000000, nanoseconds: 0 };
  const incomingDoc: Record<string, unknown> = {
    uid: 'reader-free-2',
    displayName: 'Leitor Teste',
    saveVersion: 6,
    revision: 1,
    migratedFromLocal: false,
    saveData: sanitized,
    createdAt: nowTs,
    updatedAt: nowTs,
  };

  const freeAudit = auditFirestoreUserDocRules({
    op: 'create',
    auth: { uid: 'reader-free-2', emailVerified: true },
    userId: 'reader-free-2',
    incoming: incomingDoc,
    incomingCreatedAtIsServerTime: true,
    incomingUpdatedAtIsServerTime: true,
    isPremium: false,
  });
  assert.equal(freeAudit.allowed, false);
  assert.ok(
    freeAudit.failedChecks.some((v) => v.includes('pawnId')),
    'Expected Free user audit to flag Premium pawn'
  );

  const premiumAudit = auditFirestoreUserDocRules({
    op: 'create',
    auth: { uid: 'reader-free-2', emailVerified: true },
    userId: 'reader-free-2',
    incoming: incomingDoc,
    incomingCreatedAtIsServerTime: true,
    incomingUpdatedAtIsServerTime: true,
    isPremium: true,
  });
  assert.equal(premiumAudit.allowed, true);
  assert.deepEqual(premiumAudit.failedChecks, []);
});

test('club slot eligibility enforces Free (max 1), Premium (1 own + 1 external = max 2), and Creator (max 10)', () => {
  assert.equal(FREE_MAX_CLUBS, 1);
  assert.equal(PREMIUM_MAX_OWN_CLUBS, 1);
  assert.equal(PREMIUM_MAX_EXTERNAL_CLUBS, 1);
  assert.equal(PREMIUM_MAX_TOTAL_CLUBS, 2);

  const freeUid = 'user-free-clubs';
  const premUid = 'user-prem-clubs';

  assert.equal(canUserUseMultiClub(freeUid, 'free'), false);
  assert.equal(canUserUseMultiClub(premUid, 'premium'), true);
  assert.equal(canUserUseMultiClub(MULTI_CLUB_CREATOR_UID, 'free'), true);

  // 1. Free user with 0 clubs can create or join 1 club
  const freeEmpty = evaluateClubSlotEligibility({
    uid: freeUid,
    planTier: 'free',
    activeClubs: [],
  });
  assert.equal(freeEmpty.canCreateOwnClub, true);
  assert.equal(freeEmpty.canJoinExternalClub, true);
  assert.equal(freeEmpty.canManageMultipleClubs, false);

  // 2. Free user with 1 club (own OR external) is blocked from adding a 2nd club
  const freeWithOwn = evaluateClubSlotEligibility({
    uid: freeUid,
    planTier: 'free',
    activeClubs: [{ id: 'club_own_1', founderUid: freeUid, status: 'active' }],
  });
  assert.equal(freeWithOwn.canCreateOwnClub, false);
  assert.equal(freeWithOwn.canJoinExternalClub, false);
  assert.equal(freeWithOwn.createBlockedReason, 'already-in-club-free');
  assert.equal(freeWithOwn.joinBlockedReason, 'already-in-club-free');

  assert.equal(
    canUserAddAnotherClub(freeUid, ['club_own_1'], {
      planTier: 'free',
      intent: 'join',
      existingClubIsOwn: true,
    }).allowed,
    false
  );

  // 3. Premium user with 0 clubs can create own or join external
  const premEmpty = evaluateClubSlotEligibility({
    uid: premUid,
    planTier: 'premium',
    activeClubs: [],
  });
  assert.equal(premEmpty.canCreateOwnClub, true);
  assert.equal(premEmpty.canJoinExternalClub, true);
  assert.equal(premEmpty.canManageMultipleClubs, true);
  assert.equal(premEmpty.maxTotalClubs, 2);

  // 4. Premium user with 1 own club: CANNOT create a 2nd own club, CAN join 1 external club
  const premWithOwn = evaluateClubSlotEligibility({
    uid: premUid,
    planTier: 'premium',
    activeClubs: [{ id: 'club_own_1', founderUid: premUid, status: 'active' }],
  });
  assert.equal(premWithOwn.ownClubsCount, 1);
  assert.equal(premWithOwn.externalClubsCount, 0);
  assert.equal(premWithOwn.canCreateOwnClub, false);
  assert.equal(premWithOwn.createBlockedReason, 'own-club-slot-full');
  assert.equal(premWithOwn.canJoinExternalClub, true);
  assert.equal(premWithOwn.joinBlockedReason, 'none');

  assert.equal(
    canUserAddAnotherClub(premUid, ['club_own_1'], {
      planTier: 'premium',
      intent: 'create',
      existingClubIsOwn: true,
    }).reason,
    'own-club-slot-full'
  );
  assert.equal(
    canUserAddAnotherClub(premUid, ['club_own_1'], {
      planTier: 'premium',
      intent: 'join',
      existingClubIsOwn: true,
    }).allowed,
    true
  );

  // 5. Premium user with 1 external club: CAN create 1 own club, CANNOT join a 2nd external club
  const premWithExternal = evaluateClubSlotEligibility({
    uid: premUid,
    planTier: 'premium',
    activeClubs: [
      { id: 'club_ext_1', founderUid: 'other_founder', status: 'active' },
    ],
  });
  assert.equal(premWithExternal.ownClubsCount, 0);
  assert.equal(premWithExternal.externalClubsCount, 1);
  assert.equal(premWithExternal.canCreateOwnClub, true);
  assert.equal(premWithExternal.createBlockedReason, 'none');
  assert.equal(premWithExternal.canJoinExternalClub, false);
  assert.equal(premWithExternal.joinBlockedReason, 'external-club-slot-full');

  assert.equal(
    canUserAddAnotherClub(premUid, ['club_ext_1'], {
      planTier: 'premium',
      intent: 'create',
      existingClubIsOwn: false,
    }).allowed,
    true
  );
  assert.equal(
    canUserAddAnotherClub(premUid, ['club_ext_1'], {
      planTier: 'premium',
      intent: 'join',
      existingClubIsOwn: false,
    }).reason,
    'external-club-slot-full'
  );

  // 6. Premium user with 1 own + 1 external club (2 total): both slots full
  const premFull = evaluateClubSlotEligibility({
    uid: premUid,
    planTier: 'premium',
    activeClubs: [
      { id: 'club_own_1', founderUid: premUid, status: 'active' },
      { id: 'club_ext_1', founderUid: 'other_founder', status: 'active' },
    ],
  });
  assert.equal(premFull.totalClubsCount, 2);
  assert.equal(premFull.canCreateOwnClub, false);
  assert.equal(premFull.canJoinExternalClub, false);
  assert.equal(
    canUserAddAnotherClub(premUid, ['club_own_1', 'club_ext_1'], {
      planTier: 'premium',
      intent: 'join',
    }).reason,
    'max-clubs-reached'
  );

  // 7. Authorized multi-club creator keeps up to 10 clubs
  const creatorSlots = evaluateClubSlotEligibility({
    uid: MULTI_CLUB_CREATOR_UID,
    planTier: 'free',
    activeClubs: [
      { id: 'c1', founderUid: MULTI_CLUB_CREATOR_UID, status: 'active' },
      { id: 'c2', founderUid: MULTI_CLUB_CREATOR_UID, status: 'active' },
      { id: 'c3', founderUid: 'friend_1', status: 'active' },
    ],
  });
  assert.equal(creatorSlots.isMultiClubCreator, true);
  assert.equal(creatorSlots.maxTotalClubs, 10);
  assert.equal(creatorSlots.canCreateOwnClub, true);
  assert.equal(creatorSlots.canJoinExternalClub, true);
});

test('firestore.rules enforces admin-only entitlements, Premium pawns, and 1 own + 1 external club slots', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // Admin-only writes on /users/{userId}/entitlements/{docId} block self-promotion
  assert.match(rules, /match \/entitlements\/\{docId\}/);
  assert.match(rules, /allow create: if isPlatformAdmin\(\)/);
  assert.match(rules, /allow update: if isPlatformAdmin\(\)/);
  assert.match(rules, /allow delete: if isPlatformAdmin\(\)/);
  assert.match(rules, /function isPremiumUser\(uid\)/);
  assert.match(rules, /u17y90ET7lgZKI9FK4Lkh7tGAIx1/);
  assert.match(rules, /data\.tier in \['free', 'premium'\]/);
  assert.match(rules, /data\.source in \['manual_admin', 'founder_grant', 'beta_gift'\]/);
  assert.match(rules, /data\.updatedAt is timestamp/);

  // Premium pawn enforcement across saves & clubs
  assert.match(rules, /function isFreePawnId\(pawnId\)/);
  assert.match(rules, /function isPremiumPawnId\(pawnId\)/);
  assert.match(rules, /function isAllowedPawnForUser\(pawnId, uid\)/);
  assert.match(rules, /isAllowedPawnForUser\(p\.pawnId, userId\)/);

  // Free (1) / Premium (1 own + 1 external) / Creator (10) club guards
  assert.match(rules, /function canJoinOrCreateClub\(uid\)/);
  assert.match(rules, /function canCreateNewClub\(uid\)/);
  assert.match(rules, /function canJoinExternalClub\(uid\)/);
  assert.match(rules, /function isMultiClubEligible\(uid\)/);
  assert.match(rules, /function getMaxClubsForUser\(uid\)/);
});

test('targeted manual promotion isolates Premium to promoted UID, rejects mismatched uid, and keeps zero client writes to entitlements/plan', () => {
  // 1. Mismatched uid in rawDoc fails closed to 'free'
  const mismatched = resolveUserPlanEntitlement('user_real_1', {
    uid: 'user_other_2',
    tier: 'premium',
    source: 'manual_admin',
    updatedAt: { toDate: () => new Date('2026-07-01T10:00:00.000Z') },
  });
  assert.equal(mismatched.tier, 'free');
  assert.equal(mismatched.source, 'default');

  // 2. Whitespace/blank uid fails closed to 'free'
  assert.equal(
    resolveUserPlanEntitlement('   ', { tier: 'premium', source: 'manual_admin' })
      .tier,
    'free'
  );

  // 3. Targeted manual Firestore Console document unlocks Premium for that exact UID only
  const promotedDoc = {
    uid: 'user_promoted_42',
    tier: 'premium',
    source: 'manual_admin',
    updatedAt: { toDate: () => new Date('2026-07-02T12:00:00.000Z') },
  };
  const promoted = resolveUserPlanEntitlement('user_promoted_42', promotedDoc);
  assert.equal(promoted.tier, 'premium');
  assert.equal(promoted.source, 'manual_admin');
  assert.equal(promoted.isCreatorOverride, false);
  assert.equal(promoted.updatedAt, '2026-07-02T12:00:00.000Z');

  // Another user without a doc remains strictly 'free'
  const normalUser = resolveUserPlanEntitlement('user_regular_99', null);
  assert.equal(normalUser.tier, 'free');
  assert.equal(normalUser.source, 'default');

  // Creator UID keeps explicit creator override without needing any Firestore document
  assert.equal(MULTI_CLUB_CREATOR_UID, 'u17y90ET7lgZKI9FK4Lkh7tGAIx1');
  const creator = resolveUserPlanEntitlement(MULTI_CLUB_CREATOR_UID, null);
  assert.equal(creator.tier, 'premium');
  assert.equal(creator.source, 'creator_override');
  assert.equal(creator.isCreatorOverride, true);

  // 4. planService.ts uses server-fresh read (getDocFromServer) with offline fallback and zero client writes
  const planServicePath = path.resolve(
    process.cwd(),
    'src/firebase/planService.ts'
  );
  const planServiceSrc = fs.readFileSync(planServicePath, 'utf8');
  assert.match(planServiceSrc, /getDocFromServer/);
  assert.match(planServiceSrc, /getDoc\(/);
  assert.doesNotMatch(
    planServiceSrc,
    /\b(setDoc|updateDoc|addDoc|deleteDoc|writeBatch)\b/
  );

  // 5. Ensure no other service in src/firebase/ ever writes to 'entitlements'
  const firebaseDir = path.resolve(process.cwd(), 'src/firebase');
  const serviceFiles = fs
    .readdirSync(firebaseDir)
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'));
  for (const file of serviceFiles) {
    const content = fs.readFileSync(path.join(firebaseDir, file), 'utf8');
    if (file === 'planService.ts') continue;
    assert.doesNotMatch(
      content,
      /['"]entitlements['"]/,
      `${file} should not read or write users/{uid}/entitlements/plan`
    );
  }
});
