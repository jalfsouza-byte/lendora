import { doc, getDoc, getDocFromServer } from 'firebase/firestore';
import { isMultiClubCreator } from '@/src/types/club';
import {
  createDefaultFreeEntitlement,
  resolveUserPlanEntitlement,
  type UserPlanEntitlement,
} from '@/src/types/plan';
import { db } from './firebase';

/**
 * Fetches the authenticated user's manual Free/Premium entitlement from
 * `users/{uid}/entitlements/plan` using a single lightweight server-fresh read
 * (Spark-plan friendly — zero continuous extra listeners, zero client writes).
 *
 * Security & operational invariants:
 * - Never creates or writes `users/{uid}/entitlements/plan` from the client
 *   (no batch/default writes for Free users).
 * - Platform creator (`u17y90ET7lgZKI9FK4Lkh7tGAIx1`) resolves directly to
 *   Premium creator override with 0 Firestore reads.
 * - Uses `getDocFromServer` first so manual promotions/revocations performed
 *   in the Firestore Console take effect immediately on reload; falls back to
 *   `getDoc` only if offline, and always fails closed to `'free'` when missing
 *   or unreadable.
 */
export async function fetchUserPlanEntitlement(
  uid: string
): Promise<UserPlanEntitlement> {
  const normalizedUid = typeof uid === 'string' ? uid.trim() : '';
  if (!normalizedUid) {
    return createDefaultFreeEntitlement();
  }

  if (isMultiClubCreator(normalizedUid)) {
    return resolveUserPlanEntitlement(normalizedUid, null);
  }

  const planRef = doc(db, 'users', normalizedUid, 'entitlements', 'plan');

  try {
    let snap;
    try {
      snap = await getDocFromServer(planRef);
    } catch {
      // Offline or transient transport issue: safely fall back to cached read
      snap = await getDoc(planRef);
    }

    if (!snap.exists()) {
      return createDefaultFreeEntitlement();
    }

    return resolveUserPlanEntitlement(
      normalizedUid,
      snap.data() as Record<string, unknown>
    );
  } catch {
    // Fail closed to 'free' if offline, missing, or denied
    return createDefaultFreeEntitlement();
  }
}
