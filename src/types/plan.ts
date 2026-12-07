import {
  MULTI_CLUB_CREATOR_MAX_CLUBS,
  isMultiClubCreator,
  type AdventureClub,
  type ClubRole,
} from '@/src/types/club';
import type { PawnId } from '@/src/types/game';

/**
 * Lendora account plan tier.
 * Defaults strictly to 'free' for local/unmarked/signed-out accounts.
 * Premium status is managed manually by the platform administrator (no checkout/billing).
 */
export type UserPlanTier = 'free' | 'premium';

export type UserPlanSource =
  | 'default'
  | 'manual_admin'
  | 'founder_grant'
  | 'beta_gift'
  | 'creator_override';

export type PremiumFeatureKey =
  | 'premium_pawns'
  | 'pawn_colors'
  | 'premium_accessories'
  | 'library_collections'
  | 'reading_notes'
  | 'dual_clubs'
  | 'general';

export interface UserPlanEntitlement {
  tier: UserPlanTier;
  source: UserPlanSource;
  note: string | null;
  updatedAt: string | null;
  updatedByUid: string | null;
  isCreatorOverride: boolean;
}

export interface ClubSlotEligibility {
  planTier: UserPlanTier;
  isMultiClubCreator: boolean;
  canManageMultipleClubs: boolean;
  maxTotalClubs: number;
  maxOwnClubs: number;
  maxExternalClubs: number;
  ownClubsCount: number;
  externalClubsCount: number;
  totalClubsCount: number;
  canCreateOwnClub: boolean;
  canJoinExternalClub: boolean;
  createBlockedReason:
    | 'none'
    | 'already-in-club-free'
    | 'own-club-slot-full'
    | 'max-clubs-reached';
  joinBlockedReason:
    | 'none'
    | 'already-in-club-free'
    | 'external-club-slot-full'
    | 'max-clubs-reached';
}

export const PREMIUM_WHATSAPP_DISPLAY = '+55 31 99202-6435';
export const PREMIUM_WHATSAPP_BASE_URL = 'https://wa.me/5531992026435';
export const FREE_MAX_CLUBS = 1;
export const PREMIUM_MAX_OWN_CLUBS = 1;
export const PREMIUM_MAX_EXTERNAL_CLUBS = 1;
export const PREMIUM_MAX_TOTAL_CLUBS = 2;

export function buildPremiumRequestMessage(account?: {
  uid?: string | null;
  displayName?: string | null;
} | null): string {
  const uid = account?.uid?.trim();
  const displayName = account?.displayName?.trim();
  if (uid) {
    const accountLine = displayName
      ? `Conta: ${displayName} | UID: ${uid}`
      : `UID: ${uid}`;
    return `Olá! Gostaria de saber como contribuir para apoiar o Lendora e solicitar a liberação manual do plano Premium.\n${accountLine}`;
  }
  return 'Olá! Gostaria de saber como contribuir para apoiar o Lendora e solicitar a liberação manual do plano Premium. Vou entrar com minha conta Google no app para vincular o acesso.';
}

export function buildPremiumWhatsAppUrl(account?: {
  uid?: string | null;
  displayName?: string | null;
} | null): string {
  const message = buildPremiumRequestMessage(account);
  return `${PREMIUM_WHATSAPP_BASE_URL}?text=${encodeURIComponent(message)}`;
}

const FREE_PAWNS_SET: ReadonlySet<PawnId> = new Set<PawnId>([
  'owl',
  'fox',
  'cat',
  'frog',
]);

const PREMIUM_PAWNS_SET: ReadonlySet<PawnId> = new Set<PawnId>([
  'wolf',
  'turtle',
]);

export function createDefaultFreeEntitlement(): UserPlanEntitlement {
  return {
    tier: 'free',
    source: 'default',
    note: null,
    updatedAt: null,
    updatedByUid: null,
    isCreatorOverride: false,
  };
}

/**
 * Resolves a user's active plan entitlement safely.
 * - Unmarked, offline, or missing documents ALWAYS resolve to 'free'.
 * - Only explicit manual admin entitlement (`tier === 'premium'`) or the authorized
 *   platform creator UID resolves to 'premium'.
 */
export function resolveUserPlanEntitlement(
  uid: string | null | undefined,
  rawDoc?: Record<string, unknown> | null
): UserPlanEntitlement {
  const normalizedUid = typeof uid === 'string' ? uid.trim() : '';

  if (normalizedUid && isMultiClubCreator(normalizedUid)) {
    return {
      tier: 'premium',
      source: 'creator_override',
      note: 'Acesso administrativo e multi-clube do criador.',
      updatedAt: null,
      updatedByUid: normalizedUid,
      isCreatorOverride: true,
    };
  }

  if (!normalizedUid || !rawDoc || rawDoc.tier !== 'premium') {
    return createDefaultFreeEntitlement();
  }

  // Defensive integrity guard: if the document declares a uid field, it must match the target user.
  if (
    typeof rawDoc.uid === 'string' &&
    rawDoc.uid.trim().length > 0 &&
    rawDoc.uid.trim() !== normalizedUid
  ) {
    return createDefaultFreeEntitlement();
  }

  const rawSource = rawDoc.source;
  const source: UserPlanSource =
    rawSource === 'manual_admin' ||
    rawSource === 'founder_grant' ||
    rawSource === 'beta_gift'
      ? rawSource
      : 'manual_admin';

  const note =
    typeof rawDoc.note === 'string' && rawDoc.note.trim().length > 0
      ? rawDoc.note.trim().slice(0, 120)
      : null;

  const updatedByUid =
    typeof rawDoc.updatedByUid === 'string' && rawDoc.updatedByUid.trim().length > 0
      ? rawDoc.updatedByUid.trim()
      : null;

  let updatedAt: string | null = null;
  const rawUpdatedAt = rawDoc.updatedAt;
  if (typeof rawUpdatedAt === 'string' && rawUpdatedAt.trim().length > 0) {
    updatedAt = rawUpdatedAt;
  } else if (
    rawUpdatedAt &&
    typeof rawUpdatedAt === 'object' &&
    'toDate' in rawUpdatedAt &&
    typeof (rawUpdatedAt as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      updatedAt = (rawUpdatedAt as { toDate: () => Date }).toDate().toISOString();
    } catch {
      updatedAt = null;
    }
  }

  return {
    tier: 'premium',
    source,
    note,
    updatedAt,
    updatedByUid,
    isCreatorOverride: false,
  };
}

export function isPremiumPawn(pawnId: PawnId): boolean {
  return PREMIUM_PAWNS_SET.has(pawnId);
}

export function isPawnUnlockedForPlan(
  pawnId: PawnId,
  planTier: UserPlanTier
): boolean {
  if (FREE_PAWNS_SET.has(pawnId)) return true;
  if (PREMIUM_PAWNS_SET.has(pawnId)) {
    return planTier === 'premium';
  }
  return false;
}

export function sanitizePawnIdForPlan(
  rawPawnId: unknown,
  planTier: UserPlanTier,
  fallback: PawnId = 'owl'
): PawnId {
  const candidate = String(rawPawnId) as PawnId;
  if (isPawnUnlockedForPlan(candidate, planTier)) {
    return candidate;
  }
  return FREE_PAWNS_SET.has(fallback) ? fallback : 'owl';
}

/**
 * Character fur/appearance color variations (coin-unlockable selective recolors)
 * are strictly exclusive to Premium accounts. Free accounts keep default mascot colors.
 */
export function canUsePawnColorCustomization(
  planTier: UserPlanTier
): boolean {
  return planTier === 'premium';
}

/**
 * Special themed accessory collections (e.g. Mundo Bruxo) are strictly exclusive
 * to Premium accounts. Free accounts can preview them in the shop showcase.
 */
export function canUsePremiumAccessories(
  planTier: UserPlanTier
): boolean {
  return planTier === 'premium';
}

/**
 * Custom thematic bookshelf collections/lists are strictly exclusive to Premium
 * accounts. Zero competitive advantage — personal library organization only.
 */
export function canUseShelfCollections(
  planTier: UserPlanTier
): boolean {
  return planTier === 'premium';
}

/**
 * Per-book reading notes (quotes with optional page numbers and personal
 * impressions) are strictly exclusive to Premium accounts. Zero competitive
 * advantage — personal reading journal only.
 */
export function canUseReadingNotes(
  planTier: UserPlanTier
): boolean {
  return planTier === 'premium';
}

export function canUserUseMultiClub(
  uid: string | null | undefined,
  planTier: UserPlanTier
): boolean {
  if (!uid) return false;
  return isMultiClubCreator(uid) || planTier === 'premium';
}

/**
 * Evaluates exact Adventure Club slot eligibility for Free, Premium, and Creator accounts:
 * - Free: max 1 active club total (own OR external).
 * - Premium: up to 1 own club (founder) + 1 external club (member) = max 2 active clubs total.
 * - Multi-club Creator: up to 10 active clubs total.
 */
export function evaluateClubSlotEligibility(params: {
  uid: string | null | undefined;
  planTier: UserPlanTier;
  activeClubs: readonly Pick<AdventureClub, 'id' | 'founderUid' | 'status'>[];
  fallbackActiveClubId?: string | null;
  fallbackRole?: ClubRole | null;
}): ClubSlotEligibility {
  const uid = params.uid ?? '';
  const isCreator = Boolean(uid && isMultiClubCreator(uid));
  const effectiveTier: UserPlanTier = isCreator ? 'premium' : params.planTier;

  const activeOnly = params.activeClubs.filter((c) => c.status === 'active');
  let ownClubsCount = activeOnly.filter((c) => c.founderUid === uid).length;
  let externalClubsCount = activeOnly.filter((c) => c.founderUid !== uid).length;
  let totalClubsCount = activeOnly.length;

  // Fallback before the activeClubs list has hydrated if membership already points to a club
  if (totalClubsCount === 0 && params.fallbackActiveClubId) {
    totalClubsCount = 1;
    if (params.fallbackRole === 'founder') {
      ownClubsCount = 1;
    } else {
      externalClubsCount = 1;
    }
  }

  if (isCreator) {
    const canAdd = totalClubsCount < MULTI_CLUB_CREATOR_MAX_CLUBS;
    return {
      planTier: 'premium',
      isMultiClubCreator: true,
      canManageMultipleClubs: true,
      maxTotalClubs: MULTI_CLUB_CREATOR_MAX_CLUBS,
      maxOwnClubs: MULTI_CLUB_CREATOR_MAX_CLUBS,
      maxExternalClubs: MULTI_CLUB_CREATOR_MAX_CLUBS,
      ownClubsCount,
      externalClubsCount,
      totalClubsCount,
      canCreateOwnClub: canAdd,
      canJoinExternalClub: canAdd,
      createBlockedReason: canAdd ? 'none' : 'max-clubs-reached',
      joinBlockedReason: canAdd ? 'none' : 'max-clubs-reached',
    };
  }

  if (effectiveTier === 'premium') {
    const reachedTotal = totalClubsCount >= PREMIUM_MAX_TOTAL_CLUBS;
    const ownFull = ownClubsCount >= PREMIUM_MAX_OWN_CLUBS;
    const externalFull = externalClubsCount >= PREMIUM_MAX_EXTERNAL_CLUBS;

    const canCreateOwnClub = !reachedTotal && !ownFull;
    const canJoinExternalClub = !reachedTotal && !externalFull;

    return {
      planTier: 'premium',
      isMultiClubCreator: false,
      canManageMultipleClubs: true,
      maxTotalClubs: PREMIUM_MAX_TOTAL_CLUBS,
      maxOwnClubs: PREMIUM_MAX_OWN_CLUBS,
      maxExternalClubs: PREMIUM_MAX_EXTERNAL_CLUBS,
      ownClubsCount,
      externalClubsCount,
      totalClubsCount,
      canCreateOwnClub,
      canJoinExternalClub,
      createBlockedReason: ownFull
        ? 'own-club-slot-full'
        : reachedTotal
        ? 'max-clubs-reached'
        : 'none',
      joinBlockedReason: externalFull
        ? 'external-club-slot-full'
        : reachedTotal
        ? 'max-clubs-reached'
        : 'none',
    };
  }

  const freeCanAdd = totalClubsCount < FREE_MAX_CLUBS;
  return {
    planTier: 'free',
    isMultiClubCreator: false,
    canManageMultipleClubs: false,
    maxTotalClubs: FREE_MAX_CLUBS,
    maxOwnClubs: FREE_MAX_CLUBS,
    maxExternalClubs: FREE_MAX_CLUBS,
    ownClubsCount,
    externalClubsCount,
    totalClubsCount,
    canCreateOwnClub: freeCanAdd,
    canJoinExternalClub: freeCanAdd,
    createBlockedReason: freeCanAdd ? 'none' : 'already-in-club-free',
    joinBlockedReason: freeCanAdd ? 'none' : 'already-in-club-free',
  };
}
