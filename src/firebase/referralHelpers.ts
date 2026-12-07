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

export function normalizeReferralCodeInput(raw: unknown): string {
  return normalizeFriendCode(raw);
}

export function isValidReferralCode(code: unknown): code is string {
  return isValidFriendCode(code);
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
  const baseUrl =
    typeof appUrl === 'string' && appUrl.trim().length > 0
      ? appUrl.trim().replace(/\/+$/, '')
      : '';
  const inviteLink =
    baseUrl && normalized
      ? `${baseUrl}/?${FRIEND_REFERRAL_URL_PARAM}=${encodeURIComponent(normalized)}`
      : baseUrl;
  return inviteLink
    ? `Vem ler comigo no Lendora! Entre com Google, use meu código de indicação ${normalized} na aba Recompensas e conclua sua primeira leitura de 10 minutos: ${inviteLink}`
    : `Vem ler comigo no Lendora! Entre com Google, use meu código de indicação ${normalized} na aba Recompensas e conclua sua primeira leitura de 10 minutos.`;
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
