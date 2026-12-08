import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import type { CoinWalletState } from '@/src/types/coins';
import { mergeCoinWallets, sanitizeCoinWallet } from '@/src/engine/coinEconomy';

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
): Promise<void> {
  if (!isVerifiedSignedInAs(uid)) {
    return;
  }
  const sanitized = sanitizeCoinWallet(wallet, uid);
  await setDoc(
    getCoinWalletCloudDocRef(uid),
    {
      uid,
      wallet: sanitized,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}
