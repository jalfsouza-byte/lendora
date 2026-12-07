import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { ActiveMission } from '@/src/types/game';
import { findQualifyingReferralSessionMinutes } from '@/src/engine/coinEconomy';
import {
  db,
  extractFirebaseErrorCode,
} from './firebase';
import {
  buildFriendReferralCreatePayload,
  buildFriendReferralQualifyPatch,
  FRIEND_REFERRAL_QUERY_LIMIT,
  isValidReferralCode,
  loadLocalReferralLinkStatus,
  normalizeReferralCodeInput,
  parseFriendReferralDoc,
  saveLocalReferralLinkStatus,
  summarizeFriendReferrals,
  validateReferralRegistrationInput,
  type FriendReferralCheckResult,
  type FriendReferralRecord,
} from './referralHelpers';
import { isValidFriendUid } from './friendsHelpers';

/**
 * Strictly on-demand Firestore service for semi-automatic friend referrals.
 *
 * Spark-safe & privacy-preserving design:
 * - Zero real-time Firestore listeners.
 * - Zero automatic background polling or periodic timers.
 * - Zero reads of private user cloud saves.
 * - Single-field indexed query (`where('referrerUid', '==', uid)` + `limit(10)`)
 *   triggered strictly when the reader clicks "Verificar convites".
 */

function requireReferralFirestore() {
  if (!db) {
    throw new Error(
      'A verificação de indicações exige conexão ativa com sua conta Google.'
    );
  }
  return db;
}

/**
 * On-demand single-doc read of the authenticated user's own referral link
 * (`/friendReferrals/{referredUid}`), if any.
 */
export async function fetchOwnReferralLinkOnDemand(
  referredUid: string
): Promise<FriendReferralRecord | null> {
  if (!isValidFriendUid(referredUid) || !db) {
    return null;
  }
  try {
    const snap = await getDoc(doc(db, 'friendReferrals', referredUid));
    if (!snap.exists()) {
      saveLocalReferralLinkStatus(referredUid, 'none');
      return null;
    }
    const parsed = parseFriendReferralDoc(snap.id, snap.data());
    if (parsed) {
      saveLocalReferralLinkStatus(referredUid, parsed.status);
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Registers a one-time referral link for an authenticated referred reader
 * using an inviter's Friend Code (`/friendCodes/{code}`).
 *
 * - Blocks self-referral (`referredUid === referrerUid`).
 * - Never grants premature coins (initial doc always starts as `status: 'linked'`).
 * - If the referred reader has ALREADY completed a valid >= 10 min non-demo session,
 *   immediately promotes the newly created doc to `status: 'qualified'`.
 */
export async function registerFriendReferralByCode(params: {
  referredUid: string;
  referredNickname: string;
  referralCode: string;
  missionHistory: readonly ActiveMission[];
}): Promise<{
  ok: boolean;
  message: string;
  record?: FriendReferralRecord;
}> {
  const normalizedCode = normalizeReferralCodeInput(params.referralCode);
  if (!isValidFriendUid(params.referredUid)) {
    return {
      ok: false,
      message: 'Entre com sua conta Google para vincular um código de indicação.',
    };
  }
  if (!isValidReferralCode(normalizedCode)) {
    return {
      ok: false,
      message: 'Código inválido. Confira o formato LD-XXXX-XXXX.',
    };
  }

  let firestoreDb;
  try {
    firestoreDb = requireReferralFirestore();
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Conexão com a nuvem indisponível no momento.',
    };
  }

  try {
    // 1. Check if reader already registered a referral link
    const ownRef = doc(firestoreDb, 'friendReferrals', params.referredUid);
    const existingSnap = await getDoc(ownRef);
    if (existingSnap.exists()) {
      const existing = parseFriendReferralDoc(
        existingSnap.id,
        existingSnap.data()
      );
      if (existing) {
        saveLocalReferralLinkStatus(params.referredUid, existing.status);
        return {
          ok: false,
          message:
            existing.status === 'qualified'
              ? `Você já vinculou o código ${existing.referralCode} e sua leitura de 10+ min já foi validada.`
              : `Você já vinculou o código ${existing.referralCode}. Conclua 1 sessão de 10+ min (fora do Modo Demo) para validar.`,
          record: existing,
        };
      }
      return {
        ok: false,
        message: 'Sua conta já possui uma indicação registrada.',
      };
    }

    // 2. Resolve inviter UID via single direct lookup on /friendCodes/{code}
    const codeSnap = await getDoc(
      doc(firestoreDb, 'friendCodes', normalizedCode)
    );
    if (!codeSnap.exists()) {
      return {
        ok: false,
        message: 'Código de indicação não encontrado. Peça ao seu amigo para abrir o Lendora logado com Google e conferir o código.',
      };
    }
    const codeData = codeSnap.data() as Record<string, unknown>;
    const referrerUid =
      typeof codeData.uid === 'string' ? codeData.uid : '';

    const validation = validateReferralRegistrationInput({
      referredUid: params.referredUid,
      referrerUid,
      referralCode: normalizedCode,
    });
    if (!validation.ok) {
      return { ok: false, message: validation.error };
    }

    // 3. Create initial 'linked' referral document (zero premature coins)
    const createPayload = buildFriendReferralCreatePayload({
      referredUid: validation.referredUid,
      referrerUid: validation.referrerUid,
      referralCode: validation.referralCode,
      referredNickname: params.referredNickname,
    });

    await setDoc(ownRef, {
      ...createPayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    saveLocalReferralLinkStatus(params.referredUid, 'linked');

    // 4. If reader already completed a valid >= 10 min non-demo session, qualify right away
    const qualifyingMinutes = findQualifyingReferralSessionMinutes(
      params.missionHistory
    );
    if (qualifyingMinutes !== null) {
      const patch = buildFriendReferralQualifyPatch(qualifyingMinutes);
      await updateDoc(ownRef, {
        ...patch,
        qualifiedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      saveLocalReferralLinkStatus(params.referredUid, 'qualified');
      return {
        ok: true,
        message: `Código ${validation.referralCode} vinculado e validado! Como você já concluiu uma leitura de 10+ min, seu amigo já pode clicar em "Verificar convites".`,
        record: {
          referredUid: createPayload.referredUid,
          referrerUid: createPayload.referrerUid,
          referralCode: createPayload.referralCode,
          referredNickname: createPayload.referredNickname,
          status: 'qualified',
          qualifyingMinutes: patch.qualifyingMinutes,
          qualifiedAtIso: new Date().toISOString(),
          createdAtIso: new Date().toISOString(),
          updatedAtIso: new Date().toISOString(),
        },
      };
    }

    return {
      ok: true,
      message: `Código ${validation.referralCode} vinculado! Conclua sua primeira sessão de leitura de 10+ min (fora do Modo Demo) para validar a indicação do seu amigo.`,
      record: {
        referredUid: createPayload.referredUid,
        referrerUid: createPayload.referrerUid,
        referralCode: createPayload.referralCode,
        referredNickname: createPayload.referredNickname,
        status: 'linked',
        qualifyingMinutes: 0,
        qualifiedAtIso: null,
        createdAtIso: new Date().toISOString(),
        updatedAtIso: new Date().toISOString(),
      },
    };
  } catch (err) {
    const code = extractFirebaseErrorCode(err);
    if (code === 'permission-denied') {
      return {
        ok: false,
        message:
          'Não foi possível registrar essa indicação. Verifique se você está logado com Google e não está usando o próprio código.',
      };
    }
    return {
      ok: false,
      message:
        'Não foi possível registrar o código agora. Tente novamente em instantes.',
    };
  }
}

/**
 * One-shot update invoked right after a reader finishes a valid (>= 10 min, non-demo)
 * reading session. If the reader was previously referred (`status === 'linked'`),
 * transitions `/friendReferrals/{referredUid}` once to `status: 'qualified'`.
 *
 * Uses local cache so users who were never referred or are already qualified incur
 * ZERO Firestore reads on session completion.
 */
export async function markOwnReferralQualifiedIfEligible(params: {
  referredUid: string;
  missionHistory: readonly ActiveMission[];
  forceCheck?: boolean;
}): Promise<{ qualifiedNow: boolean; record: FriendReferralRecord | null }> {
  if (!isValidFriendUid(params.referredUid) || !db) {
    return { qualifiedNow: false, record: null };
  }

  const qualifyingMinutes = findQualifyingReferralSessionMinutes(
    params.missionHistory
  );
  if (qualifyingMinutes === null) {
    return { qualifiedNow: false, record: null };
  }

  const cachedStatus = loadLocalReferralLinkStatus(params.referredUid);
  if (!params.forceCheck && cachedStatus !== 'linked') {
    return { qualifiedNow: false, record: null };
  }

  try {
    const ownRef = doc(db, 'friendReferrals', params.referredUid);
    const snap = await getDoc(ownRef);
    if (!snap.exists()) {
      saveLocalReferralLinkStatus(params.referredUid, 'none');
      return { qualifiedNow: false, record: null };
    }
    const parsed = parseFriendReferralDoc(snap.id, snap.data());
    if (!parsed) {
      return { qualifiedNow: false, record: null };
    }
    if (parsed.status === 'qualified') {
      saveLocalReferralLinkStatus(params.referredUid, 'qualified');
      return { qualifiedNow: false, record: parsed };
    }

    const patch = buildFriendReferralQualifyPatch(qualifyingMinutes);
    await updateDoc(ownRef, {
      ...patch,
      qualifiedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    saveLocalReferralLinkStatus(params.referredUid, 'qualified');
    return {
      qualifiedNow: true,
      record: {
        ...parsed,
        status: 'qualified',
        qualifyingMinutes: patch.qualifyingMinutes,
        qualifiedAtIso: new Date().toISOString(),
        updatedAtIso: new Date().toISOString(),
      },
    };
  } catch {
    return { qualifiedNow: false, record: null };
  }
}

/**
 * Strictly on-demand query triggered ONLY when the referrer clicks "Verificar convites".
 * Uses a single-field automatic index (`where('referrerUid', '==', referrerUid)` + `limit(10)`).
 * Never registers listeners or timers.
 */
export async function checkQualifiedFriendReferralsOnDemand(
  referrerUid: string
): Promise<FriendReferralCheckResult> {
  if (!isValidFriendUid(referrerUid)) {
    throw new Error(
      'Entre com sua conta Google para verificar convites.'
    );
  }
  const firestoreDb = requireReferralFirestore();
  const referralsQuery = query(
    collection(firestoreDb, 'friendReferrals'),
    where('referrerUid', '==', referrerUid),
    limit(FRIEND_REFERRAL_QUERY_LIMIT)
  );
  const snapshot = await getDocs(referralsQuery);
  const records: FriendReferralRecord[] = [];
  snapshot.forEach((docSnap) => {
    const parsed = parseFriendReferralDoc(docSnap.id, docSnap.data());
    if (parsed && parsed.referrerUid === referrerUid) {
      records.push(parsed);
    }
  });
  return summarizeFriendReferrals(records);
}
