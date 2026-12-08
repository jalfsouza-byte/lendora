import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import type { CoinWalletState } from '@/src/types/coins';
import { mergeCoinWallets, sanitizeCoinWallet } from '@/src/engine/coinEconomy';

const PENDING_WALLET_SYNC_PREFIX = 'lendora_pending_coin_wallet_sync_v1:';

function getPendingWalletSyncKey(uid: string): string {
  return `${PENDING_WALLET_SYNC_PREFIX}${uid}`;
}

export function hasPendingCoinWalletCloudSync(uid: string): boolean {
  if (!uid || uid === 'guest_local' || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(getPendingWalletSyncKey(uid)) === '1';
  } catch {
    return false;
  }
}

export function setPendingCoinWalletCloudSync(uid: string, pending: boolean): void {
  if (!uid || uid === 'guest_local' || typeof window === 'undefined') return;
  try {
    if (pending) {
      window.localStorage.setItem(getPendingWalletSyncKey(uid), '1');
    } else {
      window.localStorage.removeItem(getPendingWalletSyncKey(uid));
    }
  } catch {
    // ignore storage restriction
  }
}

function isVerifiedSignedInAs(uid: string): boolean {
  return (
    Boolean(uid) &&
    uid !== 'guest_local' &&
    Boolean(auth.currentUser) &&
    auth.currentUser?.uid === uid &&
    auth.currentUser?.emailVerified === true
  );
}

export function getCoinWalletCloudDocRef(uid: string) {
  return doc(db, 'users', uid, 'private', 'coinWallet');
}

export async function pullAndMergeCoinWalletFromCloud(
  uid: string,
  localWallet: CoinWalletState
): Promise<CoinWalletState> {
  const sanitizedLocal = sanitizeCoinWallet(localWallet, uid);
  if (!isVerifiedSignedInAs(uid)) {
    return sanitizedLocal;
  }
  try {
    const snap = await getDoc(getCoinWalletCloudDocRef(uid));
    if (!snap.exists()) {
      return sanitizedLocal;
    }
    const data = snap.data() as Record<string, unknown>;
    const rawWallet = (data?.wallet ?? data) as Partial<CoinWalletState>;
    const cloudWallet = sanitizeCoinWallet(rawWallet, uid);
    return mergeCoinWallets(cloudWallet, sanitizedLocal, uid);
  } catch {
    return sanitizedLocal;
  }
}

export async function pushCoinWalletToCloud(
  uid: string,
  wallet: CoinWalletState
): Promise<boolean> {
  const sanitized = sanitizeCoinWallet(wallet, uid);
  if (!isVerifiedSignedInAs(uid)) {
    if (uid && uid !== 'guest_local') {
      setPendingCoinWalletCloudSync(uid, true);
    }
    return false;
  }
  try {
    await setDoc(
      getCoinWalletCloudDocRef(uid),
      {
        uid,
        wallet: sanitized,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    setPendingCoinWalletCloudSync(uid, false);
    return true;
  } catch {
    setPendingCoinWalletCloudSync(uid, true);
    return false;
  }
}

export async function flushPendingCoinWalletSync(
  uid: string,
  wallet: CoinWalletState
): Promise<boolean> {
  if (!isVerifiedSignedInAs(uid)) return false;
  if (!hasPendingCoinWalletCloudSync(uid)) return true;
  return pushCoinWalletToCloud(uid, wallet);
}
