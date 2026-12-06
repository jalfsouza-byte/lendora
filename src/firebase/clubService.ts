import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  CLUB_DEFAULT_INVITE_TTL_DAYS,
  CLUB_MAX_MEMBERS,
  DEFAULT_CLUB_JOIN_SHARING_PREFERENCES,
  DEFAULT_CLUB_SHARING_PREFERENCES,
  DEFAULT_CLUB_VISIBILITY,
  MULTI_CLUB_CREATOR_MAX_CLUBS,
  isMultiClubCreator,
  type AdventureClub,
  type ClubEmblemId,
  type ClubInvite,
  type ClubJoinRequest,
  type ClubMember,
  type ClubRole,
  type ClubSharingPreferences,
  type ClubVisibility,
  type UserClubMembership,
} from '@/src/types/club';
import type { PawnId } from '@/src/types/game';
import {
  PREMIUM_MAX_TOTAL_CLUBS,
  canUserUseMultiClub,
  type UserPlanTier,
} from '@/src/types/plan';
import {
  db,
  extractFirebaseErrorCode,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  generateClubId,
  generateInviteToken,
  isValidInviteTokenFormat,
  sanitizeClubDescription,
  sanitizeClubEmblemId,
  sanitizeClubName,
  sanitizeClubNickname,
} from './clubInviteStorage';
import {
  deleteAllClubSharedBooksAsFounder,
  deleteAllOwnerSharedBooksInClub,
} from './clubSharedBooksService';
import { deleteOwnClubNudgesInClub } from './clubNudgesService';

const VALID_PAWNS: PawnId[] = ['owl', 'fox', 'cat', 'frog', 'wolf', 'turtle'];

function safePawnId(raw: unknown): PawnId {
  return VALID_PAWNS.includes(raw as PawnId) ? (raw as PawnId) : 'owl';
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function timestampToMs(value: unknown): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

export function normalizeClubVisibility(
  raw: unknown,
  fallback: ClubVisibility = 'invite_only'
): ClubVisibility {
  if (raw === 'public' || raw === 'invite_only') {
    return raw;
  }
  return fallback;
}

export function extractActiveClubIds(
  raw: Record<string, unknown> | undefined
): string[] {
  if (!raw) return [];
  const list = Array.isArray(raw.activeClubIds)
    ? raw.activeClubIds.filter(
        (id): id is string => typeof id === 'string' && id.trim().length > 0
      )
    : [];
  const activeId =
    typeof raw.activeClubId === 'string' && raw.activeClubId.trim().length > 0
      ? raw.activeClubId
      : null;
  if (list.length > 0) {
    return activeId && !list.includes(activeId) ? [activeId, ...list] : Array.from(new Set(list));
  }
  return activeId ? [activeId] : [];
}

export function canUserAddAnotherClub(
  uid: string,
  currentActiveClubIds: string[],
  options?: {
    planTier?: UserPlanTier;
    intent?: 'create' | 'join';
    existingClubIsOwn?: boolean;
  }
): {
  allowed: boolean;
  reason?:
    | 'already-in-club'
    | 'max-clubs-reached'
    | 'own-club-slot-full'
    | 'external-club-slot-full';
} {
  const uniqueCount = new Set(currentActiveClubIds.filter(Boolean)).size;
  if (isMultiClubCreator(uid)) {
    if (uniqueCount >= MULTI_CLUB_CREATOR_MAX_CLUBS) {
      return { allowed: false, reason: 'max-clubs-reached' };
    }
    return { allowed: true };
  }
  if (options?.planTier === 'premium') {
    if (uniqueCount >= PREMIUM_MAX_TOTAL_CLUBS) {
      return { allowed: false, reason: 'max-clubs-reached' };
    }
    if (uniqueCount === 1 && typeof options.existingClubIsOwn === 'boolean') {
      if (options.intent === 'create' && options.existingClubIsOwn) {
        return { allowed: false, reason: 'own-club-slot-full' };
      }
      if (options.intent === 'join' && !options.existingClubIsOwn) {
        return { allowed: false, reason: 'external-club-slot-full' };
      }
    }
    return { allowed: true };
  }
  if (uniqueCount >= 1) {
    return { allowed: false, reason: 'already-in-club' };
  }
  return { allowed: true };
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Strictly filters discoverable clubs so only active 'public' clubs appear in open search.
 * 'invite_only' and closed clubs are ALWAYS excluded.
 */
export function filterDiscoverablePublicClubs(
  clubs: AdventureClub[],
  searchTerm?: string
): AdventureClub[] {
  const needle = normalizeSearchText(searchTerm ?? '');
  return clubs
    .filter((club) => club.status === 'active' && club.visibility === 'public')
    .filter((club) => {
      if (!needle) return true;
      const haystack = normalizeSearchText(`${club.name} ${club.description}`);
      return haystack.includes(needle);
    })
    .sort((a, b) => {
      const aHasSpots = a.memberCount < a.maxMembers ? 0 : 1;
      const bHasSpots = b.memberCount < b.maxMembers ? 0 : 1;
      if (aHasSpots !== bHasSpots) return aHasSpots - bHasSpots;
      return a.name.localeCompare(b.name, 'pt-BR');
    });
}

function parseClubDoc(id: string, raw: Record<string, unknown>): AdventureClub {
  const memberUids = Array.isArray(raw.memberUids)
    ? raw.memberUids.filter((x): x is string => typeof x === 'string')
    : [];
  const status = raw.status === 'closed' ? 'closed' : 'active';
  return {
    id,
    name: String(raw.name || ''),
    description: String(raw.description || ''),
    emblemId: sanitizeClubEmblemId(String(raw.emblemId || 'owl_crest')),
    founderUid: String(raw.founderUid || ''),
    status,
    visibility:
      status === 'closed'
        ? 'invite_only'
        : normalizeClubVisibility(raw.visibility, 'invite_only'),
    memberCount: Number(raw.memberCount ?? memberUids.length) || 0,
    memberUids,
    maxMembers: Number(raw.maxMembers ?? CLUB_MAX_MEMBERS) || CLUB_MAX_MEMBERS,
    revision: Number(raw.revision ?? 1) || 1,
    createdAt: timestampToIso(raw.createdAt),
    updatedAt: timestampToIso(raw.updatedAt),
  };
}

function parseMemberDoc(
  uid: string,
  clubId: string,
  raw: Record<string, unknown>
): ClubMember {
  const prefsRaw = (raw.sharingPreferences || {}) as Record<string, unknown>;
  return {
    uid,
    clubId: String(raw.clubId || clubId),
    nickname: sanitizeClubNickname(String(raw.nickname || 'Leitor')),
    pawnId: safePawnId(raw.pawnId),
    role: raw.role === 'founder' ? 'founder' : 'member',
    status: 'active',
    sharingPreferences: {
      shareBoardPosition: Boolean(prefsRaw.shareBoardPosition),
      shareLibrarySummary: Boolean(prefsRaw.shareLibrarySummary),
      shareChronicleEvents: Boolean(prefsRaw.shareChronicleEvents),
      shareClubRankings: Boolean(prefsRaw.shareClubRankings),
    },
    joinedAt: timestampToIso(raw.joinedAt),
    updatedAt: timestampToIso(raw.updatedAt),
  };
}

function parseJoinRequestDoc(
  uid: string,
  clubId: string,
  raw: Record<string, unknown>
): ClubJoinRequest {
  const rawStatus = String(raw.status || 'pending');
  const status: ClubJoinRequest['status'] =
    rawStatus === 'approved' ||
    rawStatus === 'rejected' ||
    rawStatus === 'cancelled'
      ? rawStatus
      : 'pending';
  return {
    uid,
    clubId: String(raw.clubId || clubId),
    inviteToken: String(raw.inviteToken || ''),
    nickname: sanitizeClubNickname(String(raw.nickname || 'Leitor')),
    pawnId: safePawnId(raw.pawnId),
    status,
    createdAt: timestampToIso(raw.createdAt),
    updatedAt: timestampToIso(raw.updatedAt),
    decidedAt: raw.decidedAt ? timestampToIso(raw.decidedAt) : null,
    decidedByUid:
      typeof raw.decidedByUid === 'string' ? raw.decidedByUid : null,
  };
}

function parseInviteDoc(
  token: string,
  raw: Record<string, unknown>
): ClubInvite {
  return {
    token,
    clubId: String(raw.clubId || ''),
    clubName: String(raw.clubName || ''),
    clubEmblemId: sanitizeClubEmblemId(String(raw.clubEmblemId || 'owl_crest')),
    createdByUid: String(raw.createdByUid || ''),
    founderNickname: sanitizeClubNickname(
      String(raw.founderNickname || 'Fundador')
    ),
    status: raw.status === 'revoked' ? 'revoked' : 'active',
    expiresAt: timestampToIso(raw.expiresAt),
    expiresAtMs: timestampToMs(raw.expiresAt),
    createdAt: timestampToIso(raw.createdAt),
    updatedAt: timestampToIso(raw.updatedAt),
  };
}

function parseMembershipDoc(
  uid: string,
  raw: Record<string, unknown> | undefined
): UserClubMembership {
  if (!raw) {
    return {
      uid,
      status: 'none',
      activeClubId: null,
      activeClubIds: [],
      role: null,
      pendingClubId: null,
      pendingClubName: null,
      pendingInviteToken: null,
      updatedAt: '',
    };
  }
  const rawStatus = String(raw.status || 'none');
  const status: UserClubMembership['status'] =
    rawStatus === 'active' || rawStatus === 'pending' ? rawStatus : 'none';
  const activeClubId =
    typeof raw.activeClubId === 'string' ? raw.activeClubId : null;
  const activeClubIds = extractActiveClubIds(raw);
  return {
    uid,
    status,
    activeClubId,
    activeClubIds,
    role:
      raw.role === 'founder' || raw.role === 'member' ? raw.role : null,
    pendingClubId:
      typeof raw.pendingClubId === 'string' ? raw.pendingClubId : null,
    pendingClubName:
      typeof raw.pendingClubName === 'string' ? raw.pendingClubName : null,
    pendingInviteToken:
      typeof raw.pendingInviteToken === 'string'
        ? raw.pendingInviteToken
        : null,
    updatedAt: raw.updatedAt ? timestampToIso(raw.updatedAt) : '',
  };
}

/**
 * Parses structured FirestoreErrorInfo JSON produced by handleFirestoreError, when present.
 */
function parseStructuredFirestoreError(error: unknown): {
  path: string;
  sourceFunction: string;
  operationType: string;
  authUserId: string | null | undefined;
  authEmailVerified: boolean | null | undefined;
  innerMessage: string;
} | null {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (!raw.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(raw) as {
      error?: unknown;
      path?: unknown;
      sourceFunction?: unknown;
      operationType?: unknown;
      authInfo?: {
        userId?: string | null;
        emailVerified?: boolean | null;
      };
    };
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      path: typeof parsed.path === 'string' ? parsed.path : '',
      sourceFunction:
        typeof parsed.sourceFunction === 'string' ? parsed.sourceFunction : '',
      operationType:
        typeof parsed.operationType === 'string' ? parsed.operationType : '',
      authUserId: parsed.authInfo?.userId,
      authEmailVerified: parsed.authInfo?.emailVerified,
      innerMessage: typeof parsed.error === 'string' ? parsed.error : raw,
    };
  } catch {
    return null;
  }
}

/**
 * Translates club-specific business errors or Firestore errors into clear,
 * accurate Portuguese messages without misattributing ranking/member errors
 * to expired invites.
 */
export function formatClubErrorForUser(error: unknown): string {
  if (error instanceof ClubActionError) {
    return error.userMessage;
  }

  const code = extractFirebaseErrorCode(error);
  const info = parseStructuredFirestoreError(error);
  const rawMsg = error instanceof Error ? error.message : String(error ?? '');
  const lower = (info?.innerMessage ?? rawMsg).toLowerCase();

  if (
    code === 'unauthenticated' ||
    lower.includes('unauthenticated') ||
    (info && info.authUserId === null) ||
    (info && info.authUserId === undefined && code === 'permission-denied')
  ) {
    return 'Você precisa estar autenticado com sua conta Google para concluir esta ação. Entre novamente e tente outra vez.';
  }

  if (info && info.authEmailVerified === false && code === 'permission-denied') {
    return 'Sua conta Google precisa estar com o e-mail verificado para usar os recursos do Clube.';
  }

  if (
    code === 'unavailable' ||
    lower.includes('client is offline') ||
    lower.includes('network-request-failed') ||
    lower.includes('failed to fetch')
  ) {
    return 'Sem conexão com a nuvem no momento. Verifique sua internet e tente novamente.';
  }

  if (code === 'aborted' || code === 'failed-precondition') {
    return 'Outro participante atualizou o clube ao mesmo tempo. Tente novamente em instantes.';
  }

  if (code === 'resource-exhausted') {
    return 'Limite diário gratuito do Firestore atingido. Tente novamente amanhã.';
  }

  if (code === 'invalid-argument') {
    if (
      info?.path.includes('/rankings/') ||
      info?.sourceFunction.toLowerCase().includes('ranking')
    ) {
      return 'Não foi possível publicar seu resumo estatístico no ranking porque os dados enviados foram recusados pelo servidor. Recarregue o aplicativo e tente novamente.';
    }
    return 'Os dados enviados foram recusados pelo servidor. Recarregue o aplicativo e tente novamente.';
  }

  if (code === 'permission-denied') {
    const isRankingContext = Boolean(
      info?.path.includes('/rankings/') ||
        info?.sourceFunction.toLowerCase().includes('ranking')
    );
    if (isRankingContext) {
      return 'Permissão recusada no Ranking do Clube. As regras de segurança do Firestore para rankings podem ainda não ter sido publicadas no servidor, ou houve falha ao publicar suas estatísticas.';
    }

    const isSharedBooksContext = Boolean(
      info?.path.includes('/sharedBooks') ||
        info?.sourceFunction.toLowerCase().includes('sharedbook')
    );
    if (isSharedBooksContext) {
      return 'Permissão recusada na Biblioteca do Clube. Verifique se as regras do Firestore para sharedBooks foram publicadas ou se sua participação no clube continua ativa.';
    }

    const isInviteContext = Boolean(
      info?.path.includes('clubInvites') ||
        info?.path.includes('joinRequests') ||
        info?.sourceFunction.toLowerCase().includes('invite') ||
        info?.sourceFunction.toLowerCase().includes('join')
    );
    if (isInviteContext) {
      return 'Permissão recusada pelo servidor. Verifique se o convite ainda é válido ou se o clube ainda aceita novos participantes.';
    }

    return 'Permissão recusada pelo servidor. Verifique se sua participação ativa no clube foi alterada ou recarregue a página.';
  }

  const displayMsg = info ? info.innerMessage : rawMsg;
  return displayMsg.length > 0 && displayMsg.length <= 180
    ? displayMsg
    : 'Não foi possível concluir a ação no clube agora. Tente novamente.';
}

export class ClubActionError extends Error {
  readonly code: string;
  readonly userMessage: string;

  constructor(code: string, userMessage: string) {
    super(userMessage);
    this.name = 'ClubActionError';
    this.code = code;
    this.userMessage = userMessage;
  }
}

export type InvitePreviewResult =
  | { status: 'valid'; invite: ClubInvite }
  | { status: 'revoked'; invite: ClubInvite }
  | { status: 'expired'; invite: ClubInvite }
  | { status: 'not_found' };

/**
 * Creates a new private Adventure Club (up to 6 members) atomically:
 * - clubs/{clubId}
 * - clubs/{clubId}/members/{uid}
 * - users/{uid}/clubMembership/current
 */
export async function createAdventureClub(params: {
  uid: string;
  name: string;
  description: string;
  emblemId: ClubEmblemId;
  visibility?: ClubVisibility;
  nickname: string;
  pawnId: PawnId;
  shareBoardPosition?: boolean;
  shareClubRankings?: boolean;
  planTier?: UserPlanTier;
}): Promise<{ clubId: string }> {
  const name = sanitizeClubName(params.name);
  if (name.length < 2) {
    throw new ClubActionError(
      'invalid-name',
      'Escolha um nome com pelo menos 2 caracteres para o clube.'
    );
  }
  const description = sanitizeClubDescription(params.description);
  const emblemId = sanitizeClubEmblemId(params.emblemId);
  const visibility = normalizeClubVisibility(
    params.visibility,
    DEFAULT_CLUB_VISIBILITY
  );
  const nickname = sanitizeClubNickname(params.nickname);
  const pawnId = safePawnId(params.pawnId);

  const clubId = generateClubId();
  const clubRef = doc(db, 'clubs', clubId);
  const memberRef = doc(db, 'clubs', clubId, 'members', params.uid);
  const membershipRef = doc(db, 'users', params.uid, 'clubMembership', 'current');
  const planTier: UserPlanTier = params.planTier ?? 'free';
  const allowMultiClub = canUserUseMultiClub(params.uid, planTier);

  try {
    await runTransaction(db, async (tx) => {
      const membershipSnap = await tx.get(membershipRef);
      const currentMembership = membershipSnap.exists()
        ? (membershipSnap.data() as Record<string, unknown>)
        : undefined;
      const currentActiveIds = extractActiveClubIds(currentMembership);

      let existingClubIsOwn: boolean | undefined;
      if (
        !isMultiClubCreator(params.uid) &&
        planTier === 'premium' &&
        currentActiveIds.length === 1
      ) {
        const existingClubSnap = await tx.get(
          doc(db, 'clubs', currentActiveIds[0])
        );
        if (existingClubSnap.exists()) {
          existingClubIsOwn =
            existingClubSnap.data()?.founderUid === params.uid;
        }
      }

      const eligibility = canUserAddAnotherClub(params.uid, currentActiveIds, {
        planTier,
        intent: 'create',
        existingClubIsOwn,
      });
      if (!eligibility.allowed) {
        if (eligibility.reason === 'own-club-slot-full') {
          throw new ClubActionError(
            'own-club-slot-full',
            'No plano Premium você pode manter até 1 clube próprio e participar de 1 clube externo.'
          );
        }
        if (eligibility.reason === 'max-clubs-reached') {
          const maxCap = isMultiClubCreator(params.uid)
            ? MULTI_CLUB_CREATOR_MAX_CLUBS
            : PREMIUM_MAX_TOTAL_CLUBS;
          throw new ClubActionError(
            'max-clubs-reached',
            `Você atingiu o limite máximo de ${maxCap} clubes ativos simultâneos.`
          );
        }
        throw new ClubActionError(
          'already-in-club',
          'Você já participa de um clube ativo. No plano Free o limite é de 1 clube por vez.'
        );
      }

      tx.set(clubRef, {
        id: clubId,
        name,
        description,
        emblemId,
        founderUid: params.uid,
        status: 'active',
        visibility,
        memberCount: 1,
        memberUids: [params.uid],
        maxMembers: CLUB_MAX_MEMBERS,
        revision: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(memberRef, {
        uid: params.uid,
        clubId,
        nickname,
        pawnId,
        role: 'founder',
        status: 'active',
        sharingPreferences: {
          ...DEFAULT_CLUB_JOIN_SHARING_PREFERENCES,
          shareBoardPosition: Boolean(
            params.shareBoardPosition ??
              DEFAULT_CLUB_JOIN_SHARING_PREFERENCES.shareBoardPosition
          ),
          shareClubRankings: Boolean(
            params.shareClubRankings ??
              DEFAULT_CLUB_JOIN_SHARING_PREFERENCES.shareClubRankings
          ),
        },
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const nextActiveClubIds = [...currentActiveIds, clubId];
      const baseMembershipFields: Record<string, unknown> = {
        status: 'active',
        activeClubId: clubId,
        role: 'founder',
        pendingClubId: null,
        pendingClubName: null,
        pendingInviteToken: null,
        updatedAt: serverTimestamp(),
      };
      if (allowMultiClub) {
        baseMembershipFields.activeClubIds = nextActiveClubIds;
      }

      if (membershipSnap.exists()) {
        tx.update(membershipRef, baseMembershipFields);
      } else {
        tx.set(membershipRef, {
          uid: params.uid,
          ...baseMembershipFields,
        });
      }
    });

    return { clubId };
  } catch (error) {
    if (error instanceof ClubActionError) throw error;
    handleFirestoreError(error, OperationType.CREATE, `clubs/${clubId}`, {
      sourceFunction: 'createAdventureClub',
    });
  }
}

/**
 * Founder updates club name, description, emblem, and optional visibility atomically with revision increment.
 */
export async function updateClubMetadata(params: {
  clubId: string;
  founderUid: string;
  name: string;
  description: string;
  emblemId: ClubEmblemId;
  visibility?: ClubVisibility;
}): Promise<void> {
  const name = sanitizeClubName(params.name);
  if (name.length < 2) {
    throw new ClubActionError(
      'invalid-name',
      'O nome do clube precisa ter pelo menos 2 caracteres.'
    );
  }
  const description = sanitizeClubDescription(params.description);
  const emblemId = sanitizeClubEmblemId(params.emblemId);
  const clubRef = doc(db, 'clubs', params.clubId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(clubRef);
      if (!snap.exists()) {
        throw new ClubActionError('not-found', 'Clube não encontrado.');
      }
      const data = snap.data() as Record<string, unknown>;
      if (data.status !== 'active') {
        throw new ClubActionError('club-closed', 'Este clube já foi encerrado.');
      }
      if (data.founderUid !== params.founderUid) {
        throw new ClubActionError(
          'not-founder',
          'Apenas o fundador pode editar as informações do clube.'
        );
      }
      const nextRevision = (Number(data.revision) || 1) + 1;
      const updatePayload: Record<string, unknown> = {
        name,
        description,
        emblemId,
        revision: nextRevision,
        updatedAt: serverTimestamp(),
      };
      if (params.visibility) {
        updatePayload.visibility = normalizeClubVisibility(
          params.visibility,
          DEFAULT_CLUB_VISIBILITY
        );
      }
      tx.update(clubRef, updatePayload);
    });
  } catch (error) {
    if (error instanceof ClubActionError) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `clubs/${params.clubId}`, {
      sourceFunction: 'updateClubMetadata',
    });
  }
}

/**
 * Lists active open ('public') clubs for discovery/search.
 * Strictly queries visibility == 'public' (single-field index, Spark-friendly)
 * so 'invite_only' clubs are never exposed.
 */
export async function listPublicClubs(
  searchTerm?: string
): Promise<AdventureClub[]> {
  try {
    const q = query(
      collection(db, 'clubs'),
      where('visibility', '==', 'public'),
      limit(30)
    );
    const snap = await getDocs(q);
    const parsed = snap.docs.map((d) =>
      parseClubDoc(d.id, d.data() as Record<string, unknown>)
    );
    return filterDiscoverablePublicClubs(parsed, searchTerm);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'clubs', {
      sourceFunction: 'listPublicClubs',
    });
  }
}

/**
 * Directly joins an open ('public') club atomically.
 * Strictly blocks joining 'invite_only' clubs (requires invite link + founder approval),
 * enforces max 6 members, and enforces single-club limit for regular users (max 10 for creator).
 */
export async function joinPublicClub(params: {
  clubId: string;
  uid: string;
  nickname: string;
  pawnId: PawnId;
  shareBoardPosition?: boolean;
  shareClubRankings?: boolean;
  planTier?: UserPlanTier;
}): Promise<{ clubId: string; clubName: string }> {
  const nickname = sanitizeClubNickname(params.nickname);
  const pawnId = safePawnId(params.pawnId);
  const clubRef = doc(db, 'clubs', params.clubId);
  const memberRef = doc(db, 'clubs', params.clubId, 'members', params.uid);
  const membershipRef = doc(db, 'users', params.uid, 'clubMembership', 'current');
  const planTier: UserPlanTier = params.planTier ?? 'free';
  const allowMultiClub = canUserUseMultiClub(params.uid, planTier);

  let joinedClubName = 'Clube de Aventura';

  try {
    await runTransaction(db, async (tx) => {
      const [clubSnap, existingMemberSnap, membershipSnap] = await Promise.all([
        tx.get(clubRef),
        tx.get(memberRef),
        tx.get(membershipRef),
      ]);

      if (!clubSnap.exists()) {
        throw new ClubActionError('club-not-found', 'Clube não encontrado.');
      }
      const club = parseClubDoc(
        params.clubId,
        clubSnap.data() as Record<string, unknown>
      );
      joinedClubName = club.name;

      if (club.status !== 'active') {
        throw new ClubActionError('club-closed', 'Este clube já foi encerrado.');
      }
      if (club.visibility !== 'public') {
        throw new ClubActionError(
          'invite-only-club',
          'Este clube é privado e aceita entrada apenas por link de convite e aprovação do fundador.'
        );
      }
      if (
        existingMemberSnap.exists() ||
        club.memberUids.includes(params.uid)
      ) {
        throw new ClubActionError(
          'already-member',
          'Você já participa deste clube.'
        );
      }
      if (
        club.memberCount >= club.maxMembers ||
        club.memberUids.length >= CLUB_MAX_MEMBERS
      ) {
        throw new ClubActionError(
          'club-full',
          `Este clube já está cheio (máximo de ${CLUB_MAX_MEMBERS} participantes).`
        );
      }

      const currentMembership = membershipSnap.exists()
        ? (membershipSnap.data() as Record<string, unknown>)
        : undefined;
      const currentActiveIds = extractActiveClubIds(currentMembership);

      let existingClubIsOwn: boolean | undefined;
      if (
        !isMultiClubCreator(params.uid) &&
        planTier === 'premium' &&
        currentActiveIds.length === 1
      ) {
        const existingClubSnap = await tx.get(
          doc(db, 'clubs', currentActiveIds[0])
        );
        if (existingClubSnap.exists()) {
          existingClubIsOwn =
            existingClubSnap.data()?.founderUid === params.uid;
        }
      }

      const eligibility = canUserAddAnotherClub(params.uid, currentActiveIds, {
        planTier,
        intent: 'join',
        existingClubIsOwn,
      });
      if (!eligibility.allowed) {
        if (eligibility.reason === 'external-club-slot-full') {
          throw new ClubActionError(
            'external-club-slot-full',
            'No plano Premium você pode participar de até 1 clube externo além do seu clube próprio.'
          );
        }
        if (eligibility.reason === 'max-clubs-reached') {
          const maxCap = isMultiClubCreator(params.uid)
            ? MULTI_CLUB_CREATOR_MAX_CLUBS
            : PREMIUM_MAX_TOTAL_CLUBS;
          throw new ClubActionError(
            'max-clubs-reached',
            `Você atingiu o limite máximo de ${maxCap} clubes ativos simultâneos.`
          );
        }
        throw new ClubActionError(
          'already-in-club',
          'Você já participa de um clube ativo. No plano Free o limite é de 1 clube por vez.'
        );
      }

      const nextMemberUids = [...club.memberUids, params.uid];
      tx.update(clubRef, {
        memberCount: nextMemberUids.length,
        memberUids: nextMemberUids,
        revision: club.revision + 1,
        updatedAt: serverTimestamp(),
      });

      tx.set(memberRef, {
        uid: params.uid,
        clubId: params.clubId,
        nickname,
        pawnId,
        role: 'member',
        status: 'active',
        sharingPreferences: {
          ...DEFAULT_CLUB_JOIN_SHARING_PREFERENCES,
          shareBoardPosition: Boolean(
            params.shareBoardPosition ??
              DEFAULT_CLUB_JOIN_SHARING_PREFERENCES.shareBoardPosition
          ),
          shareClubRankings: Boolean(
            params.shareClubRankings ??
              DEFAULT_CLUB_JOIN_SHARING_PREFERENCES.shareClubRankings
          ),
        },
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const nextActiveIds = [...currentActiveIds, params.clubId];
      const membershipPayload: Record<string, unknown> = {
        status: 'active',
        activeClubId: params.clubId,
        role: 'member',
        pendingClubId: null,
        pendingClubName: null,
        pendingInviteToken: null,
        updatedAt: serverTimestamp(),
      };
      if (allowMultiClub) {
        membershipPayload.activeClubIds = nextActiveIds;
      }

      if (membershipSnap.exists()) {
        tx.update(membershipRef, membershipPayload);
      } else {
        tx.set(membershipRef, {
          uid: params.uid,
          ...membershipPayload,
        });
      }
    });

    return { clubId: params.clubId, clubName: joinedClubName };
  } catch (error) {
    if (error instanceof ClubActionError) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `clubs/${params.clubId}`, {
      sourceFunction: 'joinPublicClub',
    });
  }
}

/**
 * Switches the currently selected/viewed active club for multi-club accounts (Premium or authorized creator).
 */
export async function switchSelectedActiveClub(params: {
  uid: string;
  targetClubId: string;
  planTier?: UserPlanTier;
}): Promise<void> {
  if (!canUserUseMultiClub(params.uid, params.planTier ?? 'free')) {
    throw new ClubActionError(
      'multi-club-not-allowed',
      'Alternar entre múltiplos clubes é um recurso exclusivo do plano Premium.'
    );
  }

  const memberRef = doc(
    db,
    'clubs',
    params.targetClubId,
    'members',
    params.uid
  );
  const membershipRef = doc(db, 'users', params.uid, 'clubMembership', 'current');

  try {
    await runTransaction(db, async (tx) => {
      const [memberSnap, membershipSnap] = await Promise.all([
        tx.get(memberRef),
        tx.get(membershipRef),
      ]);

      if (!memberSnap.exists()) {
        throw new ClubActionError(
          'not-member',
          'Você não faz mais parte deste clube.'
        );
      }
      if (!membershipSnap.exists()) {
        throw new ClubActionError(
          'membership-not-found',
          'Não foi possível localizar sua lista de clubes ativos.'
        );
      }
      const memberRole: ClubRole =
        memberSnap.data()?.role === 'founder' ? 'founder' : 'member';
      tx.update(membershipRef, {
        activeClubId: params.targetClubId,
        role: memberRole,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof ClubActionError) throw error;
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `users/${params.uid}/clubMembership/current`,
      { sourceFunction: 'switchSelectedActiveClub' }
    );
  }
}

/**
 * Self-heals multi-club membership pointer if another founder removed the user
 * from a club or dissolved one of their clubs while they were viewing another club.
 */
export async function reconcileMultiClubMembership(params: {
  uid: string;
  validActiveClubs: AdventureClub[];
  planTier?: UserPlanTier;
}): Promise<void> {
  if (!canUserUseMultiClub(params.uid, params.planTier ?? 'free')) return;

  const membershipRef = doc(db, 'users', params.uid, 'clubMembership', 'current');
  const validIds = params.validActiveClubs
    .filter((c) => c.status === 'active' && c.memberUids.includes(params.uid))
    .map((c) => c.id);

  try {
    await runTransaction(db, async (tx) => {
      const membershipSnap = await tx.get(membershipRef);
      if (!membershipSnap.exists()) return;
      const data = membershipSnap.data() as Record<string, unknown>;
      const currentActiveId =
        typeof data.activeClubId === 'string' ? data.activeClubId : null;
      const currentIds = extractActiveClubIds(data);

      const prunedIds = currentIds.filter((id) => validIds.includes(id));
      const needsActiveFix =
        currentActiveId !== null && !validIds.includes(currentActiveId);
      const needsListPrune = prunedIds.length < currentIds.length;
      if (!needsActiveFix && !needsListPrune) return;

      const nextActiveId =
        currentActiveId && validIds.includes(currentActiveId)
          ? currentActiveId
          : prunedIds[0] ?? validIds[0] ?? null;

      if (!nextActiveId) {
        tx.update(membershipRef, {
          status: 'none',
          activeClubId: null,
          activeClubIds: [],
          role: null,
          pendingClubId: null,
          pendingClubName: null,
          pendingInviteToken: null,
          updatedAt: serverTimestamp(),
        });
        return;
      }

      const nextMemberSnap = await tx.get(
        doc(db, 'clubs', nextActiveId, 'members', params.uid)
      );
      if (!nextMemberSnap.exists()) return;
      const nextRole: ClubRole =
        nextMemberSnap.data()?.role === 'founder' ? 'founder' : 'member';

      if (needsListPrune && Array.isArray(data.activeClubIds)) {
        tx.update(membershipRef, {
          activeClubId: nextActiveId,
          activeClubIds: prunedIds,
          role: nextRole,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(membershipRef, {
          activeClubId: nextActiveId,
          role: nextRole,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch {
    // Non-blocking background self-heal
  }
}

/**
 * Member updates only their own minimal shared profile (nickname, pawn, future E3 preferences).
 */
export async function updateOwnMemberProfile(params: {
  clubId: string;
  uid: string;
  nickname: string;
  pawnId: PawnId;
  sharingPreferences?: ClubSharingPreferences;
}): Promise<void> {
  const memberRef = doc(db, 'clubs', params.clubId, 'members', params.uid);
  const nickname = sanitizeClubNickname(params.nickname);
  const pawnId = safePawnId(params.pawnId);

  try {
    const updatePayload: Record<string, unknown> = {
      nickname,
      pawnId,
      updatedAt: serverTimestamp(),
    };
    if (params.sharingPreferences) {
      updatePayload.sharingPreferences = {
        shareBoardPosition: Boolean(params.sharingPreferences.shareBoardPosition),
        shareLibrarySummary: Boolean(
          params.sharingPreferences.shareLibrarySummary
        ),
        shareChronicleEvents: Boolean(
          params.sharingPreferences.shareChronicleEvents
        ),
        shareClubRankings: Boolean(
          params.sharingPreferences.shareClubRankings
        ),
      };
    }
    await updateDoc(memberRef, updatePayload);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `clubs/${params.clubId}/members/${params.uid}`,
      { sourceFunction: 'updateOwnMemberProfile' }
    );
  }
}

/**
 * Founder generates an unpredictable, expirable, revocable invite link token.
 */
export async function createClubInvite(params: {
  clubId: string;
  founderUid: string;
  founderNickname: string;
  clubName: string;
  clubEmblemId: ClubEmblemId;
  ttlDays?: number;
}): Promise<ClubInvite> {
  const token = generateInviteToken();
  const ttlDays = Math.max(
    1,
    Math.min(30, Math.round(params.ttlDays ?? CLUB_DEFAULT_INVITE_TTL_DAYS))
  );
  const expiresAtDate = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  const expiresAtTs = Timestamp.fromDate(expiresAtDate);
  const inviteRef = doc(db, 'clubInvites', token);

  const clubName = sanitizeClubName(params.clubName);
  const clubEmblemId = sanitizeClubEmblemId(params.clubEmblemId);
  const founderNickname = sanitizeClubNickname(params.founderNickname);

  try {
    await setDoc(inviteRef, {
      token,
      clubId: params.clubId,
      clubName,
      clubEmblemId,
      createdByUid: params.founderUid,
      founderNickname,
      status: 'active',
      expiresAt: expiresAtTs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const nowIso = new Date().toISOString();
    return {
      token,
      clubId: params.clubId,
      clubName,
      clubEmblemId,
      createdByUid: params.founderUid,
      founderNickname,
      status: 'active',
      expiresAt: expiresAtDate.toISOString(),
      expiresAtMs: expiresAtDate.getTime(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `clubInvites/${token}`, {
      sourceFunction: 'createClubInvite',
    });
  }
}

/**
 * Founder revokes an active invite immediately so no new join requests can use it.
 */
export async function revokeClubInvite(token: string): Promise<void> {
  if (!isValidInviteTokenFormat(token)) {
    throw new ClubActionError('invalid-token', 'Código de convite inválido.');
  }
  const inviteRef = doc(db, 'clubInvites', token);
  try {
    await updateDoc(inviteRef, {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clubInvites/${token}`, {
      sourceFunction: 'revokeClubInvite',
    });
  }
}

/**
 * Looks up a single invite card by its unpredictable token.
 * Never accesses private club data or members.
 */
export async function fetchClubInvitePreview(
  rawToken: string
): Promise<InvitePreviewResult> {
  const token = (rawToken || '').trim();
  if (!isValidInviteTokenFormat(token)) {
    return { status: 'not_found' };
  }
  const inviteRef = doc(db, 'clubInvites', token);
  try {
    const snap = await getDoc(inviteRef);
    if (!snap.exists()) {
      return { status: 'not_found' };
    }
    const invite = parseInviteDoc(
      token,
      snap.data() as Record<string, unknown>
    );
    if (invite.status === 'revoked') {
      return { status: 'revoked', invite };
    }
    if (invite.expiresAtMs <= Date.now()) {
      return { status: 'expired', invite };
    }
    return { status: 'valid', invite };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `clubInvites/${token}`, {
      sourceFunction: 'fetchClubInvitePreview',
    });
  }
}

/**
 * Friend submits a join request using a valid, active, unexpired invite token.
 * Atomically updates clubs/{clubId}/joinRequests/{uid} and users/{uid}/clubMembership/current.
 */
export async function requestJoinClub(params: {
  inviteToken: string;
  uid: string;
  nickname: string;
  pawnId: PawnId;
  planTier?: UserPlanTier;
}): Promise<{ clubId: string; clubName: string }> {
  const token = (params.inviteToken || '').trim();
  if (!isValidInviteTokenFormat(token)) {
    throw new ClubActionError(
      'invalid-token',
      'O link ou código de convite não é válido.'
    );
  }

  const preview = await fetchClubInvitePreview(token);
  if (preview.status === 'not_found') {
    throw new ClubActionError(
      'invite-not-found',
      'Convite não encontrado. Peça um novo link ao fundador do clube.'
    );
  }
  if (preview.status === 'revoked') {
    throw new ClubActionError(
      'invite-revoked',
      'Este convite foi revogado pelo fundador e não pode mais ser utilizado.'
    );
  }
  if (preview.status === 'expired') {
    throw new ClubActionError(
      'invite-expired',
      'Este convite expirou. Peça um novo link ao fundador do clube.'
    );
  }

  const { invite } = preview;
  const nickname = sanitizeClubNickname(params.nickname);
  const pawnId = safePawnId(params.pawnId);
  const planTier: UserPlanTier = params.planTier ?? 'free';
  const allowMultiClub = canUserUseMultiClub(params.uid, planTier);

  const requestRef = doc(
    db,
    'clubs',
    invite.clubId,
    'joinRequests',
    params.uid
  );
  const membershipRef = doc(db, 'users', params.uid, 'clubMembership', 'current');

  try {
    await runTransaction(db, async (tx) => {
      const [membershipSnap, existingReqSnap] = await Promise.all([
        tx.get(membershipRef),
        tx.get(requestRef),
      ]);

      const currentMembership = membershipSnap.exists()
        ? (membershipSnap.data() as Record<string, unknown>)
        : undefined;
      const currentActiveIds = extractActiveClubIds(currentMembership);
      if (currentActiveIds.includes(invite.clubId)) {
        throw new ClubActionError(
          'already-member',
          'Você já participa deste clube.'
        );
      }

      let existingClubIsOwn: boolean | undefined;
      if (
        !isMultiClubCreator(params.uid) &&
        planTier === 'premium' &&
        currentActiveIds.length === 1
      ) {
        const existingClubSnap = await tx.get(
          doc(db, 'clubs', currentActiveIds[0])
        );
        if (existingClubSnap.exists()) {
          existingClubIsOwn =
            existingClubSnap.data()?.founderUid === params.uid;
        }
      }

      const eligibility = canUserAddAnotherClub(params.uid, currentActiveIds, {
        planTier,
        intent: 'join',
        existingClubIsOwn,
      });
      if (!eligibility.allowed) {
        if (eligibility.reason === 'external-club-slot-full') {
          throw new ClubActionError(
            'external-club-slot-full',
            'No plano Premium você pode participar de até 1 clube externo além do seu clube próprio.'
          );
        }
        if (eligibility.reason === 'max-clubs-reached') {
          const maxCap = isMultiClubCreator(params.uid)
            ? MULTI_CLUB_CREATOR_MAX_CLUBS
            : PREMIUM_MAX_TOTAL_CLUBS;
          throw new ClubActionError(
            'max-clubs-reached',
            `Você atingiu o limite máximo de ${maxCap} clubes ativos simultâneos.`
          );
        }
        throw new ClubActionError(
          'already-in-club',
          'Você já participa de um clube ativo. No plano Free o limite é de 1 clube por vez.'
        );
      }

      if (existingReqSnap.exists()) {
        const existingData = existingReqSnap.data() as Record<string, unknown>;
        if (existingData.status === 'pending') {
          throw new ClubActionError(
            'already-pending',
            'Você já tem uma solicitação pendente para este clube. Aguarde a aprovação do fundador.'
          );
        }
        tx.update(requestRef, {
          inviteToken: token,
          nickname,
          pawnId,
          status: 'pending',
          decidedAt: null,
          decidedByUid: null,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(requestRef, {
          uid: params.uid,
          clubId: invite.clubId,
          inviteToken: token,
          nickname,
          pawnId,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          decidedAt: null,
          decidedByUid: null,
        });
      }

      const keepActiveMultiClub =
        allowMultiClub &&
        currentMembership?.status === 'active' &&
        Boolean(currentMembership?.activeClubId);

      if (membershipSnap.exists() && keepActiveMultiClub) {
        tx.update(membershipRef, {
          pendingClubId: invite.clubId,
          pendingClubName: invite.clubName,
          pendingInviteToken: token,
          updatedAt: serverTimestamp(),
        });
      } else if (membershipSnap.exists()) {
        tx.update(membershipRef, {
          status: 'pending',
          activeClubId: null,
          role: null,
          pendingClubId: invite.clubId,
          pendingClubName: invite.clubName,
          pendingInviteToken: token,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(membershipRef, {
          uid: params.uid,
          status: 'pending',
          activeClubId: null,
          role: null,
          pendingClubId: invite.clubId,
          pendingClubName: invite.clubName,
          pendingInviteToken: token,
          updatedAt: serverTimestamp(),
        });
      }
    });

    return { clubId: invite.clubId, clubName: invite.clubName };
  } catch (error) {
    if (error instanceof ClubActionError) throw error;
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') {
      throw new ClubActionError(
        'request-denied',
        'Não foi possível enviar a solicitação. O clube pode estar cheio (máx. 6 participantes), encerrado ou o convite expirou/foi revogado.'
      );
    }
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `clubs/${invite.clubId}/joinRequests/${params.uid}`,
      { sourceFunction: 'requestJoinClub' }
    );
  }
}

/**
 * Requester cancels their own pending join request.
 */
export async function cancelJoinRequest(params: {
  clubId: string;
  uid: string;
}): Promise<void> {
  const requestRef = doc(
    db,
    'clubs',
    params.clubId,
    'joinRequests',
    params.uid
  );
  const membershipRef = doc(db, 'users', params.uid, 'clubMembership', 'current');

  try {
    await runTransaction(db, async (tx) => {
      const [reqSnap, membershipSnap] = await Promise.all([
        tx.get(requestRef),
        tx.get(membershipRef),
      ]);

      if (reqSnap.exists() && reqSnap.data()?.status === 'pending') {
        tx.update(requestRef, {
          status: 'cancelled',
          updatedAt: serverTimestamp(),
        });
      }

      if (
        membershipSnap.exists() &&
        membershipSnap.data()?.pendingClubId === params.clubId
      ) {
        if (membershipSnap.data()?.status === 'active') {
          tx.update(membershipRef, {
            pendingClubId: null,
            pendingClubName: null,
            pendingInviteToken: null,
            updatedAt: serverTimestamp(),
          });
        } else if (membershipSnap.data()?.status === 'pending') {
          tx.update(membershipRef, {
            status: 'none',
            activeClubId: null,
            role: null,
            pendingClubId: null,
            pendingClubName: null,
            pendingInviteToken: null,
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `clubs/${params.clubId}/joinRequests/${params.uid}`,
      { sourceFunction: 'cancelJoinRequest' }
    );
  }
}

/**
 * Founder atomically approves a pending join request:
 * - Enforces hard cap of 6 members under concurrent approvals
 * - Enforces single active club per player
 * - Updates club memberCount + memberUids + revision
 * - Creates member doc
 * - Marks joinRequest as approved
 * - Updates requester's clubMembership pointer to active
 */
export async function approveJoinRequest(params: {
  clubId: string;
  founderUid: string;
  requesterUid: string;
}): Promise<void> {
  const clubRef = doc(db, 'clubs', params.clubId);
  const requestRef = doc(
    db,
    'clubs',
    params.clubId,
    'joinRequests',
    params.requesterUid
  );
  const memberRef = doc(
    db,
    'clubs',
    params.clubId,
    'members',
    params.requesterUid
  );
  const requesterMembershipRef = doc(
    db,
    'users',
    params.requesterUid,
    'clubMembership',
    'current'
  );

  try {
    await runTransaction(db, async (tx) => {
      const [clubSnap, reqSnap, existingMemberSnap, reqMembershipSnap] =
        await Promise.all([
          tx.get(clubRef),
          tx.get(requestRef),
          tx.get(memberRef),
          tx.get(requesterMembershipRef),
        ]);

      if (!clubSnap.exists()) {
        throw new ClubActionError('club-not-found', 'Clube não encontrado.');
      }
      const club = parseClubDoc(
        params.clubId,
        clubSnap.data() as Record<string, unknown>
      );
      if (club.status !== 'active') {
        throw new ClubActionError('club-closed', 'Este clube já foi encerrado.');
      }
      if (club.founderUid !== params.founderUid) {
        throw new ClubActionError(
          'not-founder',
          'Apenas o fundador pode aprovar solicitações de entrada.'
        );
      }
      if (!reqSnap.exists()) {
        throw new ClubActionError(
          'request-not-found',
          'Solicitação não encontrada.'
        );
      }
      const req = parseJoinRequestDoc(
        params.requesterUid,
        params.clubId,
        reqSnap.data() as Record<string, unknown>
      );
      if (req.status !== 'pending') {
        throw new ClubActionError(
          'request-not-pending',
          'Esta solicitação já foi decidida ou cancelada.'
        );
      }
      if (
        existingMemberSnap.exists() ||
        club.memberUids.includes(params.requesterUid)
      ) {
        throw new ClubActionError(
          'already-member',
          'Este jogador já participa do clube.'
        );
      }
      if (
        club.memberCount >= club.maxMembers ||
        club.memberUids.length >= CLUB_MAX_MEMBERS
      ) {
        throw new ClubActionError(
          'club-full',
          `O clube já atingiu o limite máximo de ${CLUB_MAX_MEMBERS} participantes.`
        );
      }
      const targetMembership = reqMembershipSnap.exists()
        ? (reqMembershipSnap.data() as Record<string, unknown>)
        : undefined;
      const targetActiveIds = extractActiveClubIds(targetMembership);
      const targetIsMultiClubCapable =
        isMultiClubCreator(params.requesterUid) ||
        (targetMembership?.status === 'active' && targetActiveIds.length >= 1);
      const targetEligibility = canUserAddAnotherClub(
        params.requesterUid,
        targetActiveIds,
        {
          planTier: targetIsMultiClubCapable ? 'premium' : 'free',
          intent: 'join',
        }
      );
      if (!targetEligibility.allowed) {
        throw new ClubActionError(
          'requester-in-other-club',
          targetEligibility.reason === 'max-clubs-reached'
            ? `Este jogador já atingiu o limite máximo de clubes ativos simultâneos.`
            : 'Este jogador já entrou em outro clube ativo.'
        );
      }

      const nextMemberUids = [...club.memberUids, params.requesterUid];
      tx.update(clubRef, {
        memberCount: nextMemberUids.length,
        memberUids: nextMemberUids,
        revision: club.revision + 1,
        updatedAt: serverTimestamp(),
      });

      tx.set(memberRef, {
        uid: params.requesterUid,
        clubId: params.clubId,
        nickname: req.nickname,
        pawnId: req.pawnId,
        role: 'member',
        status: 'active',
        sharingPreferences: { ...DEFAULT_CLUB_JOIN_SHARING_PREFERENCES },
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(requestRef, {
        status: 'approved',
        decidedAt: serverTimestamp(),
        decidedByUid: params.founderUid,
        updatedAt: serverTimestamp(),
      });

      const nextTargetFields: Record<string, unknown> = {
        status: 'active',
        activeClubId: params.clubId,
        role: 'member',
        pendingClubId: null,
        pendingClubName: null,
        pendingInviteToken: null,
        updatedAt: serverTimestamp(),
      };
      if (targetIsMultiClubCapable) {
        nextTargetFields.activeClubIds = Array.from(
          new Set([...targetActiveIds, params.clubId])
        );
      }

      if (reqMembershipSnap.exists()) {
        tx.update(requesterMembershipRef, nextTargetFields);
      } else {
        tx.set(requesterMembershipRef, {
          uid: params.requesterUid,
          ...nextTargetFields,
        });
      }
    });
  } catch (error) {
    if (error instanceof ClubActionError) throw error;
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `clubs/${params.clubId}/joinRequests/${params.requesterUid}`,
      { sourceFunction: 'approveJoinRequest' }
    );
  }
}

/**
 * Founder rejects a pending join request and clears the requester's pending club pointer.
 */
export async function rejectJoinRequest(params: {
  clubId: string;
  founderUid: string;
  requesterUid: string;
}): Promise<void> {
  const requestRef = doc(
    db,
    'clubs',
    params.clubId,
    'joinRequests',
    params.requesterUid
  );
  const requesterMembershipRef = doc(
    db,
    'users',
    params.requesterUid,
    'clubMembership',
    'current'
  );

  try {
    await runTransaction(db, async (tx) => {
      const [reqSnap, membershipSnap] = await Promise.all([
        tx.get(requestRef),
        tx.get(requesterMembershipRef),
      ]);

      if (!reqSnap.exists() || reqSnap.data()?.status !== 'pending') {
        throw new ClubActionError(
          'request-not-pending',
          'Esta solicitação já foi decidida ou cancelada.'
        );
      }

      tx.update(requestRef, {
        status: 'rejected',
        decidedAt: serverTimestamp(),
        decidedByUid: params.founderUid,
        updatedAt: serverTimestamp(),
      });

      if (
        membershipSnap.exists() &&
        membershipSnap.data()?.pendingClubId === params.clubId
      ) {
        if (membershipSnap.data()?.status === 'active') {
          tx.update(requesterMembershipRef, {
            pendingClubId: null,
            pendingClubName: null,
            pendingInviteToken: null,
            updatedAt: serverTimestamp(),
          });
        } else if (membershipSnap.data()?.activeClubId === null) {
          tx.update(requesterMembershipRef, {
            status: 'none',
            activeClubId: null,
            role: null,
            pendingClubId: null,
            pendingClubName: null,
            pendingInviteToken: null,
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (error) {
    if (error instanceof ClubActionError) throw error;
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `clubs/${params.clubId}/joinRequests/${params.requesterUid}`,
      { sourceFunction: 'rejectJoinRequest' }
    );
  }
}

/**
 * Founder removes a non-founder participant atomically, synchronously revoking all club access.
 */
export async function removeClubMember(params: {
  clubId: string;
  founderUid: string;
  targetUid: string;
}): Promise<void> {
  if (params.founderUid === params.targetUid) {
    throw new ClubActionError(
      'cannot-remove-founder',
      'O fundador não pode remover a si mesmo. Transfira a liderança ou encerre o clube.'
    );
  }

  const clubRef = doc(db, 'clubs', params.clubId);
  const targetMemberRef = doc(
    db,
    'clubs',
    params.clubId,
    'members',
    params.targetUid
  );
  const targetMembershipRef = doc(
    db,
    'users',
    params.targetUid,
    'clubMembership',
    'current'
  );
  const targetProgressRef = doc(
    db,
    'clubs',
    params.clubId,
    'progress',
    params.targetUid
  );
  const targetRankingRef = doc(
    db,
    'clubs',
    params.clubId,
    'rankings',
    params.targetUid
  );

  // Best-effort cleanup of the removed member's opt-in sharedBooks projections while founder still holds authority
  try {
    await deleteAllOwnerSharedBooksInClub({
      clubId: params.clubId,
      ownerUid: params.targetUid,
    });
  } catch {
    // Active-member UI filter and rules already prevent non-member access if rules are still rolling out
  }

  const targetIsMultiClub = isMultiClubCreator(params.targetUid);

  try {
    await runTransaction(db, async (tx) => {
      const [clubSnap, memberSnap, membershipSnap] = await Promise.all([
        tx.get(clubRef),
        tx.get(targetMemberRef),
        targetIsMultiClub ? Promise.resolve(null) : tx.get(targetMembershipRef),
      ]);

      if (!clubSnap.exists()) {
        throw new ClubActionError('club-not-found', 'Clube não encontrado.');
      }
      const club = parseClubDoc(
        params.clubId,
        clubSnap.data() as Record<string, unknown>
      );
      if (club.founderUid !== params.founderUid) {
        throw new ClubActionError(
          'not-founder',
          'Apenas o fundador pode remover participantes.'
        );
      }
      if (!memberSnap.exists() || !club.memberUids.includes(params.targetUid)) {
        throw new ClubActionError(
          'member-not-found',
          'Este participante já saiu do clube.'
        );
      }

      const nextMemberUids = club.memberUids.filter(
        (id) => id !== params.targetUid
      );
      tx.update(clubRef, {
        memberCount: nextMemberUids.length,
        memberUids: nextMemberUids,
        revision: club.revision + 1,
        updatedAt: serverTimestamp(),
      });

      tx.delete(targetMemberRef);
      // Unconditionally delete progress/{targetUid} and rankings/{targetUid} without reading them
      // so private members can be removed cleanly without read access.
      tx.delete(targetProgressRef);
      tx.delete(targetRankingRef);

      if (
        membershipSnap &&
        membershipSnap.exists() &&
        membershipSnap.data()?.activeClubId === params.clubId
      ) {
        const targetIds = extractActiveClubIds(
          membershipSnap.data() as Record<string, unknown>
        );
        // If member still belongs to another active club (Premium dual-club), let their client self-heal cleanly
        if (targetIds.length <= 1) {
          tx.update(targetMembershipRef, {
            status: 'none',
            activeClubId: null,
            role: null,
            pendingClubId: null,
            pendingClubName: null,
            pendingInviteToken: null,
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (error) {
    if (error instanceof ClubActionError) throw error;
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `clubs/${params.clubId}/members/${params.targetUid}`,
      { sourceFunction: 'removeClubMember' }
    );
  }
}

/**
 * Non-founder member leaves the club voluntarily in a single atomic transaction.
 */
export async function leaveClubVoluntarily(params: {
  clubId: string;
  uid: string;
}): Promise<void> {
  const clubRef = doc(db, 'clubs', params.clubId);
  const memberRef = doc(db, 'clubs', params.clubId, 'members', params.uid);
  const membershipRef = doc(db, 'users', params.uid, 'clubMembership', 'current');
  const progressRef = doc(db, 'clubs', params.clubId, 'progress', params.uid);
  const rankingRef = doc(db, 'clubs', params.clubId, 'rankings', params.uid);

  // Cleanly remove the leaving member's own opt-in sharedBooks projections & nudges while still an active member
  try {
    await Promise.allSettled([
      deleteAllOwnerSharedBooksInClub({
        clubId: params.clubId,
        ownerUid: params.uid,
      }),
      deleteOwnClubNudgesInClub({
        clubId: params.clubId,
        uid: params.uid,
      }),
    ]);
  } catch {
    // Non-blocking safeguard so voluntary leave always succeeds
  }

  try {
    await runTransaction(db, async (tx) => {
      const [clubSnap, memberSnap, membershipSnap] = await Promise.all([
        tx.get(clubRef),
        tx.get(memberRef),
        tx.get(membershipRef),
      ]);

      if (!clubSnap.exists()) {
        throw new ClubActionError('club-not-found', 'Clube não encontrado.');
      }
      const club = parseClubDoc(
        params.clubId,
        clubSnap.data() as Record<string, unknown>
      );
      if (club.founderUid === params.uid) {
        throw new ClubActionError(
          'founder-cannot-leave',
          'Como fundador, transfira a liderança para outro participante ou encerre o clube.'
        );
      }
      if (!memberSnap.exists() || !club.memberUids.includes(params.uid)) {
        throw new ClubActionError(
          'not-member',
          'Você não faz mais parte deste clube.'
        );
      }

      const membershipData = membershipSnap.exists()
        ? (membershipSnap.data() as Record<string, unknown>)
        : undefined;
      const prevActiveIds = extractActiveClubIds(membershipData);
      const remainingClubIds = prevActiveIds.filter(
        (id) => id !== params.clubId
      );
      const fallbackNextClubId = remainingClubIds[0] ?? null;
      const fallbackNextMemberSnap = fallbackNextClubId
        ? await tx.get(
            doc(db, 'clubs', fallbackNextClubId, 'members', params.uid)
          )
        : null;

      const nextMemberUids = club.memberUids.filter((id) => id !== params.uid);
      tx.update(clubRef, {
        memberCount: nextMemberUids.length,
        memberUids: nextMemberUids,
        revision: club.revision + 1,
        updatedAt: serverTimestamp(),
      });

      tx.delete(memberRef);
      tx.delete(progressRef);
      tx.delete(rankingRef);

      if (membershipSnap.exists()) {
        if (fallbackNextClubId && fallbackNextMemberSnap?.exists()) {
          const nextRole: ClubRole =
            fallbackNextMemberSnap.data()?.role === 'founder'
              ? 'founder'
              : 'member';
          tx.update(membershipRef, {
            activeClubId: fallbackNextClubId,
            activeClubIds: remainingClubIds,
            role: nextRole,
            updatedAt: serverTimestamp(),
          });
        } else {
          const clearPayload: Record<string, unknown> = {
            status: 'none',
            activeClubId: null,
            role: null,
            pendingClubId: null,
            pendingClubName: null,
            pendingInviteToken: null,
            updatedAt: serverTimestamp(),
          };
          if (Array.isArray(membershipData?.activeClubIds)) {
            clearPayload.activeClubIds = [];
          }
          tx.update(membershipRef, clearPayload);
        }
      }
    });
  } catch (error) {
    if (error instanceof ClubActionError) throw error;
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `clubs/${params.clubId}/members/${params.uid}`,
      { sourceFunction: 'leaveClubVoluntarily' }
    );
  }
}

/**
 * Founder explicitly transfers club administration to another active member.
 */
export async function transferClubFounder(params: {
  clubId: string;
  currentFounderUid: string;
  newFounderUid: string;
}): Promise<void> {
  if (params.currentFounderUid === params.newFounderUid) {
    throw new ClubActionError(
      'same-founder',
      'Selecione outro participante para assumir a liderança.'
    );
  }

  const clubRef = doc(db, 'clubs', params.clubId);
  const oldFounderMemberRef = doc(
    db,
    'clubs',
    params.clubId,
    'members',
    params.currentFounderUid
  );
  const newFounderMemberRef = doc(
    db,
    'clubs',
    params.clubId,
    'members',
    params.newFounderUid
  );
  const oldFounderMembershipRef = doc(
    db,
    'users',
    params.currentFounderUid,
    'clubMembership',
    'current'
  );
  const newFounderMembershipRef = doc(
    db,
    'users',
    params.newFounderUid,
    'clubMembership',
    'current'
  );

  try {
    await runTransaction(db, async (tx) => {
      const newFounderIsMultiClub = isMultiClubCreator(params.newFounderUid);
      const [clubSnap, newMemberSnap, oldMembershipSnap, newMembershipSnap] =
        await Promise.all([
          tx.get(clubRef),
          tx.get(newFounderMemberRef),
          tx.get(oldFounderMembershipRef),
          newFounderIsMultiClub
            ? Promise.resolve(null)
            : tx.get(newFounderMembershipRef),
        ]);

      if (!clubSnap.exists()) {
        throw new ClubActionError('club-not-found', 'Clube não encontrado.');
      }
      const club = parseClubDoc(
        params.clubId,
        clubSnap.data() as Record<string, unknown>
      );
      if (club.founderUid !== params.currentFounderUid) {
        throw new ClubActionError(
          'not-founder',
          'Apenas o fundador atual pode transferir a administração.'
        );
      }
      if (
        !newMemberSnap.exists() ||
        !club.memberUids.includes(params.newFounderUid)
      ) {
        throw new ClubActionError(
          'target-not-member',
          'O participante escolhido não faz mais parte do clube.'
        );
      }

      tx.update(clubRef, {
        founderUid: params.newFounderUid,
        revision: club.revision + 1,
        updatedAt: serverTimestamp(),
      });
      tx.update(oldFounderMemberRef, {
        role: 'member',
        updatedAt: serverTimestamp(),
      });
      tx.update(newFounderMemberRef, {
        role: 'founder',
        updatedAt: serverTimestamp(),
      });
      if (
        oldMembershipSnap.exists() &&
        oldMembershipSnap.data()?.activeClubId === params.clubId
      ) {
        tx.update(oldFounderMembershipRef, {
          role: 'member',
          updatedAt: serverTimestamp(),
        });
      }
      if (
        newMembershipSnap &&
        newMembershipSnap.exists() &&
        newMembershipSnap.data()?.activeClubId === params.clubId
      ) {
        tx.update(newFounderMembershipRef, {
          role: 'founder',
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (error instanceof ClubActionError) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `clubs/${params.clubId}`, {
      sourceFunction: 'transferClubFounder',
    });
  }
}

/**
 * Founder closes/dissolves the club atomically:
 * - Marks clubs/{clubId} as closed with memberCount=0, memberUids=[]
 * - Deletes all <= 6 member documents
 * - Clears all <= 6 members' clubMembership pointers
 * - Best-effort revokes active invites created by the founder for this club
 */
export async function dissolveClub(params: {
  clubId: string;
  founderUid: string;
}): Promise<void> {
  const clubRef = doc(db, 'clubs', params.clubId);

  // Best-effort revoke active invites created by this founder before closing
  try {
    const invitesQuery = query(
      collection(db, 'clubInvites'),
      where('createdByUid', '==', params.founderUid)
    );
    const inviteSnaps = await getDocs(invitesQuery);
    for (const invDoc of inviteSnaps.docs) {
      const invData = invDoc.data();
      if (invData?.clubId === params.clubId && invData?.status === 'active') {
        await updateDoc(invDoc.ref, {
          status: 'revoked',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }
  } catch {
    // Closing the club already blocks all invites server-side via club.status == 'active'
  }

  // Cleanly delete all opt-in sharedBooks projections before closing the club
  try {
    await deleteAllClubSharedBooksAsFounder({ clubId: params.clubId });
  } catch {
    // Closing the club already blocks all future member reads/writes server-side
  }

  try {
    await runTransaction(db, async (tx) => {
      const clubSnap = await tx.get(clubRef);
      if (!clubSnap.exists()) {
        throw new ClubActionError('club-not-found', 'Clube não encontrado.');
      }
      const club = parseClubDoc(
        params.clubId,
        clubSnap.data() as Record<string, unknown>
      );
      if (club.founderUid !== params.founderUid) {
        throw new ClubActionError(
          'not-founder',
          'Apenas o fundador pode encerrar o clube.'
        );
      }

      const uidsToClear = Array.from(
        new Set([...club.memberUids, params.founderUid])
      );
      const membershipRefs = uidsToClear.map((uid) =>
        doc(db, 'users', uid, 'clubMembership', 'current')
      );
      const memberRefs = uidsToClear.map((uid) =>
        doc(db, 'clubs', params.clubId, 'members', uid)
      );
      const progressRefs = uidsToClear.map((uid) =>
        doc(db, 'clubs', params.clubId, 'progress', uid)
      );
      const rankingRefs = uidsToClear.map((uid) =>
        doc(db, 'clubs', params.clubId, 'rankings', uid)
      );

      const [membershipSnaps, memberSnaps] = await Promise.all([
        Promise.all(
          uidsToClear.map((uid, idx) =>
            uid !== params.founderUid && isMultiClubCreator(uid)
              ? Promise.resolve(null)
              : tx.get(membershipRefs[idx])
          )
        ),
        Promise.all(memberRefs.map((ref) => tx.get(ref))),
      ]);

      // If founder belongs to other clubs (Premium or creator), check their next club's role before writing
      const founderIdx = uidsToClear.indexOf(params.founderUid);
      const founderMembershipSnap =
        founderIdx >= 0 ? membershipSnaps[founderIdx] : null;
      const founderMembershipData = founderMembershipSnap?.exists()
        ? (founderMembershipSnap.data() as Record<string, unknown>)
        : undefined;
      const founderRemainingIds = extractActiveClubIds(
        founderMembershipData
      ).filter((id) => id !== params.clubId);
      const founderNextClubId = founderRemainingIds[0] ?? null;
      const founderNextMemberSnap = founderNextClubId
        ? await tx.get(
            doc(db, 'clubs', founderNextClubId, 'members', params.founderUid)
          )
        : null;

      tx.update(clubRef, {
        status: 'closed',
        visibility: 'invite_only',
        memberCount: 0,
        memberUids: [],
        revision: club.revision + 1,
        updatedAt: serverTimestamp(),
      });

      for (let i = 0; i < memberRefs.length; i += 1) {
        if (memberSnaps[i].exists()) {
          tx.delete(memberRefs[i]);
        }
        // Unconditionally delete progress/{uid} and rankings/{uid} without reading them
        // so private members are dissolved cleanly.
        tx.delete(progressRefs[i]);
        tx.delete(rankingRefs[i]);
      }

      for (let i = 0; i < membershipRefs.length; i += 1) {
        const uid = uidsToClear[i];
        const snap = membershipSnaps[i];
        if (!snap || !snap.exists()) continue;

        if (
          uid === params.founderUid &&
          founderNextClubId &&
          founderNextMemberSnap?.exists()
        ) {
          const nextRole: ClubRole =
            founderNextMemberSnap.data()?.role === 'founder'
              ? 'founder'
              : 'member';
          tx.update(membershipRefs[i], {
            activeClubId: founderNextClubId,
            activeClubIds: founderRemainingIds,
            role: nextRole,
            updatedAt: serverTimestamp(),
          });
        } else if (snap.data()?.activeClubId === params.clubId) {
          const memberIds = extractActiveClubIds(
            snap.data() as Record<string, unknown>
          );
          if (memberIds.length <= 1) {
            const clearPayload: Record<string, unknown> = {
              status: 'none',
              activeClubId: null,
              role: null,
              pendingClubId: null,
              pendingClubName: null,
              pendingInviteToken: null,
              updatedAt: serverTimestamp(),
            };
            if (Array.isArray(snap.data()?.activeClubIds)) {
              clearPayload.activeClubIds = [];
            }
            tx.update(membershipRefs[i], clearPayload);
          }
        }
      }
    });
  } catch (error) {
    if (error instanceof ClubActionError) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `clubs/${params.clubId}`, {
      sourceFunction: 'dissolveClub',
    });
  }
}

// ============================================================================
// Scoped Real-Time Listeners (strictly released on unmount / club change / sign-out)
// ============================================================================

export function subscribeToUserClubMembership(
  uid: string,
  onData: (membership: UserClubMembership) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const ref = doc(db, 'users', uid, 'clubMembership', 'current');
  return onSnapshot(
    ref,
    (snap) => {
      onData(
        parseMembershipDoc(
          uid,
          snap.exists() ? (snap.data() as Record<string, unknown>) : undefined
        )
      );
    },
    (err) => {
      onError(err);
    }
  );
}

export function subscribeToClub(
  clubId: string,
  onData: (club: AdventureClub | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const ref = doc(db, 'clubs', clubId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(parseClubDoc(clubId, snap.data() as Record<string, unknown>));
    },
    (err) => {
      onError(err);
    }
  );
}

/**
 * Subscribes to all active clubs the authenticated user belongs to using a single
 * automatic array-contains index on memberUids (zero composite indexes).
 * Used primarily for the authorized multi-club creator's club switcher and active-club sync.
 */
export function subscribeToUserActiveClubs(
  uid: string,
  onData: (clubs: AdventureClub[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'clubs'),
    where('memberUids', 'array-contains', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const clubs = snap.docs
        .map((d) => parseClubDoc(d.id, d.data() as Record<string, unknown>))
        .filter((club) => club.status === 'active')
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      onData(clubs);
    },
    (err) => {
      onError(err);
    }
  );
}

export function subscribeToClubMembers(
  clubId: string,
  onData: (members: ClubMember[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const ref = collection(db, 'clubs', clubId, 'members');
  return onSnapshot(
    ref,
    (snap) => {
      const members = snap.docs
        .map((d) =>
          parseMemberDoc(d.id, clubId, d.data() as Record<string, unknown>)
        )
        .sort((a, b) => {
          if (a.role !== b.role) return a.role === 'founder' ? -1 : 1;
          return a.joinedAt.localeCompare(b.joinedAt);
        });
      onData(members);
    },
    (err) => {
      onError(err);
    }
  );
}

export function subscribeToClubJoinRequests(
  clubId: string,
  onData: (requests: ClubJoinRequest[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const ref = collection(db, 'clubs', clubId, 'joinRequests');
  return onSnapshot(
    ref,
    (snap) => {
      const pending = snap.docs
        .map((d) =>
          parseJoinRequestDoc(d.id, clubId, d.data() as Record<string, unknown>)
        )
        .filter((r) => r.status === 'pending')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(pending);
    },
    (err) => {
      onError(err);
    }
  );
}

export function subscribeToOwnJoinRequest(
  clubId: string,
  uid: string,
  onData: (request: ClubJoinRequest | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const ref = doc(db, 'clubs', clubId, 'joinRequests', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(parseJoinRequestDoc(uid, clubId, snap.data() as Record<string, unknown>));
    },
    (err) => {
      onError(err);
    }
  );
}

export function subscribeToFounderInvites(
  clubId: string,
  founderUid: string,
  onData: (invites: ClubInvite[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'clubInvites'),
    where('createdByUid', '==', founderUid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => parseInviteDoc(d.id, d.data() as Record<string, unknown>))
        .filter((inv) => inv.clubId === clubId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (err) => {
      onError(err);
    }
  );
}
