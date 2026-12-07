import {
  isValidFriendCode,
  isValidFriendUid,
  normalizeFriendCode,
  sanitizeFriendNickname,
} from './friendsHelpers';

export type FriendReferralStatus = 'linked' | 'qualified';

export interface FriendReferralRecord {
  referredUid: string;
  referrerUid: string;
  referralCode: string;
  referredNickname: string;
  status: FriendReferralStatus;
  qualifyingMinutes: number;
  qualifiedAtIso: string | null;
  createdAtIso: string | null;
  updatedAtIso: string | null;
}

export interface FriendReferralCheckResult {
  referrals: FriendReferralRecord[];
  qualifiedCount: number;
  pendingCount: number;
  qualifiedNicknames: string[];
  checkedAtIso: string;
}

export type LocalReferralLinkCacheStatus = 'none' | 'linked' | 'qualified';

export const FRIEND_REFERRAL_QUERY_LIMIT = 10;
export const FRIEND_REFERRAL_MIN_QUALIFYING_MINUTES = 10;
export const FRIEND_REFERRAL_MAX_QUALIFYING_MINUTES = 1440;
export const FRIEND_REFERRAL_URL_PARAM = 'ref';

const LOCAL_REFERRAL_STATUS_PREFIX = 'lendora_referral_link_status_v1:';
const PENDING_REFERRAL_CODE_STORAGE_KEY = 'lendora_pending_referral_code_v1';

export function normalizeReferralCodeInput(raw: unknown): string {
  return normalizeFriendCode(raw);
}

export function isValidReferralCode(code: unknown): code is string {
  return isValidFriendCode(code);
}

/**
 * Builds the canonical, stable invite URL permanently tied to a reader's referral code
 * (remains identical even after all 3 coin milestones are credited).
 */
export function buildReferralInviteUrl(
  referralCode: string,
  appUrl?: string
): string {
  const normalized = normalizeReferralCodeInput(referralCode);
  const rawBase =
    typeof appUrl === 'string' && appUrl.trim().length > 0
      ? appUrl.trim()
      : '';
  if (!rawBase) {
    return isValidReferralCode(normalized)
      ? `/?${FRIEND_REFERRAL_URL_PARAM}=${encodeURIComponent(normalized)}`
      : '';
  }

  try {
    const parsed = new URL(rawBase);
    parsed.search = '';
    parsed.hash = '';
    if (isValidReferralCode(normalized)) {
      parsed.searchParams.set(FRIEND_REFERRAL_URL_PARAM, normalized);
    }
    return parsed.toString();
  } catch {
    const cleanBase = rawBase.replace(/[?#].*$/, '').replace(/\/+$/, '');
    return isValidReferralCode(normalized)
      ? `${cleanBase}/?${FRIEND_REFERRAL_URL_PARAM}=${encodeURIComponent(normalized)}`
      : cleanBase;
  }
}

/**
 * Extracts and validates a referral code from an invite URL (`?ref=LD-XXXX-XXXX`).
 */
export function extractReferralCodeFromUrl(urlInput: string): string | null {
  if (typeof urlInput !== 'string' || !urlInput.trim()) return null;
  try {
    const parsed = new URL(urlInput, 'https://lendora.local');
    const raw =
      parsed.searchParams.get(FRIEND_REFERRAL_URL_PARAM) ??
      parsed.searchParams.get('referralCode');
    if (!raw) return null;
    const normalized = normalizeReferralCodeInput(raw);
    return isValidReferralCode(normalized) ? normalized : null;
  } catch {
    return null;
  }
}

/**
 * Returns a safe prefill referral code only when valid and strictly distinct
 * from the signed-in reader's own referral code (anti-self-referral guard).
 */
export function resolveSafePrefillReferralCode(
  pendingCode: string | null | undefined,
  ownReferralCode: string | null | undefined
): string {
  const normalizedPending = normalizeReferralCodeInput(pendingCode);
  if (!isValidReferralCode(normalizedPending)) return '';
  const normalizedOwn = normalizeReferralCodeInput(ownReferralCode);
  if (normalizedOwn && normalizedPending === normalizedOwn) {
    return '';
  }
  return normalizedPending;
}

export function validateReferralRegistrationInput(params: {
  referredUid: unknown;
  referrerUid: unknown;
  referralCode: unknown;
}): { ok: true; referredUid: string; referrerUid: string; referralCode: string } | { ok: false; error: string } {
  if (!isValidFriendUid(params.referredUid)) {
    return {
      ok: false,
      error: 'Entre com sua conta Google para registrar um código de indicação.',
    };
  }
  const normalizedCode = normalizeReferralCodeInput(params.referralCode);
  if (!isValidReferralCode(normalizedCode)) {
    return {
      ok: false,
      error: 'Código de indicação inválido. Use o formato LD-XXXX-XXXX.',
    };
  }
  if (!isValidFriendUid(params.referrerUid)) {
    return {
      ok: false,
      error: 'Código de indicação não encontrado.',
    };
  }
  if (params.referredUid === params.referrerUid) {
    return {
      ok: false,
      error: 'Você não pode usar o seu próprio código de indicação.',
    };
  }
  return {
    ok: true,
    referredUid: params.referredUid,
    referrerUid: params.referrerUid,
    referralCode: normalizedCode,
  };
}

export function buildFriendReferralCreatePayload(params: {
  referredUid: string;
  referrerUid: string;
  referralCode: string;
  referredNickname: string;
}): {
  referredUid: string;
  referrerUid: string;
  referralCode: string;
  referredNickname: string;
  status: 'linked';
  qualifyingMinutes: 0;
  qualifiedAt: null;
} {
  const validation = validateReferralRegistrationInput(params);
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  return {
    referredUid: validation.referredUid,
    referrerUid: validation.referrerUid,
    referralCode: validation.referralCode,
    referredNickname: sanitizeFriendNickname(params.referredNickname),
    status: 'linked',
    qualifyingMinutes: 0,
    qualifiedAt: null,
  };
}

export function buildFriendReferralQualifyPatch(qualifyingMinutes: number): {
  status: 'qualified';
  qualifyingMinutes: number;
} {
  const safeMinutes = Number.isFinite(qualifyingMinutes)
    ? Math.floor(qualifyingMinutes)
    : 0;
  if (safeMinutes < FRIEND_REFERRAL_MIN_QUALIFYING_MINUTES) {
    throw new Error(
      'É preciso concluir ao menos 1 sessão válida de 10 minutos para validar a indicação.'
    );
  }
  return {
    status: 'qualified',
    qualifyingMinutes: Math.min(
      FRIEND_REFERRAL_MAX_QUALIFYING_MINUTES,
      safeMinutes
    ),
  };
}

function toIsoStringOrNull(raw: unknown): string | null {
  if (!raw) return null;
  if (typeof raw === 'string') return raw;
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'toDate' in raw &&
    typeof (raw as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      const date = (raw as { toDate: () => Date }).toDate();
      return Number.isFinite(date.getTime()) ? date.toISOString() : null;
    } catch {
      return null;
    }
  }
  if (raw instanceof Date && Number.isFinite(raw.getTime())) {
    return raw.toISOString();
  }
  return null;
}

export function parseFriendReferralDoc(
  docId: string,
  raw: unknown
): FriendReferralRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const referredUid =
    typeof obj.referredUid === 'string' && isValidFriendUid(obj.referredUid)
      ? obj.referredUid
      : isValidFriendUid(docId)
      ? docId
      : null;
  const referrerUid =
    typeof obj.referrerUid === 'string' && isValidFriendUid(obj.referrerUid)
      ? obj.referrerUid
      : null;
  const referralCode = normalizeReferralCodeInput(obj.referralCode);
  if (!referredUid || !referrerUid || referredUid === referrerUid) {
    return null;
  }
  if (!isValidReferralCode(referralCode)) {
    return null;
  }
  const status: FriendReferralStatus =
    obj.status === 'qualified' ? 'qualified' : 'linked';
  const rawMinutes =
    typeof obj.qualifyingMinutes === 'number' &&
    Number.isFinite(obj.qualifyingMinutes)
      ? Math.floor(obj.qualifyingMinutes)
      : 0;
  const qualifyingMinutes =
    status === 'qualified'
      ? Math.max(
          FRIEND_REFERRAL_MIN_QUALIFYING_MINUTES,
          Math.min(FRIEND_REFERRAL_MAX_QUALIFYING_MINUTES, rawMinutes)
        )
      : 0;

  return {
    referredUid,
    referrerUid,
    referralCode,
    referredNickname: sanitizeFriendNickname(obj.referredNickname),
    status,
    qualifyingMinutes,
    qualifiedAtIso:
      status === 'qualified' ? toIsoStringOrNull(obj.qualifiedAt) : null,
    createdAtIso: toIsoStringOrNull(obj.createdAt),
    updatedAtIso: toIsoStringOrNull(obj.updatedAt),
  };
}

export function summarizeFriendReferrals(
  referrals: readonly FriendReferralRecord[],
  checkedAtIso = new Date().toISOString()
): FriendReferralCheckResult {
  const valid = referrals.filter(
    (item) => item.referredUid !== item.referrerUid
  );
  const qualified = valid.filter(
    (item) =>
      item.status === 'qualified' &&
      item.qualifyingMinutes >= FRIEND_REFERRAL_MIN_QUALIFYING_MINUTES
  );
  const pending = valid.filter((item) => item.status === 'linked');

  return {
    referrals: [...valid],
    qualifiedCount: qualified.length,
    pendingCount: pending.length,
    qualifiedNicknames: qualified.map((item) => item.referredNickname),
    checkedAtIso,
  };
}

export function buildReferralShareMessage(
  referralCode: string,
  appUrl?: string
): string {
  const normalized = normalizeReferralCodeInput(referralCode);
  const inviteLink = appUrl
    ? buildReferralInviteUrl(normalized, appUrl)
    : '';
  return inviteLink
    ? `Vem ler comigo no Lendora! Entre com Google, vincule meu código de indicação ${normalized} no seu Perfil e conclua sua primeira leitura de 10 minutos: ${inviteLink}`
    : `Vem ler comigo no Lendora! Entre com Google, vincule meu código de indicação ${normalized} no seu Perfil e conclua sua primeira leitura de 10 minutos.`;
}

export function loadLocalReferralLinkStatus(
  uid: string
): LocalReferralLinkCacheStatus | null {
  if (!isValidFriendUid(uid) || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(
      `${LOCAL_REFERRAL_STATUS_PREFIX}${uid}`
    );
    if (raw === 'none' || raw === 'linked' || raw === 'qualified') {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveLocalReferralLinkStatus(
  uid: string,
  status: LocalReferralLinkCacheStatus
): void {
  if (!isValidFriendUid(uid) || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${LOCAL_REFERRAL_STATUS_PREFIX}${uid}`,
      status
    );
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function loadPendingReferralCode(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PENDING_REFERRAL_CODE_STORAGE_KEY);
    if (!raw) return null;
    const normalized = normalizeReferralCodeInput(raw);
    return isValidReferralCode(normalized) ? normalized : null;
  } catch {
    return null;
  }
}

export function savePendingReferralCode(code: string): void {
  if (typeof window === 'undefined') return;
  const normalized = normalizeReferralCodeInput(code);
  if (!isValidReferralCode(normalized)) return;
  try {
    window.localStorage.setItem(PENDING_REFERRAL_CODE_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function clearPendingReferralCode(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PENDING_REFERRAL_CODE_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
}
