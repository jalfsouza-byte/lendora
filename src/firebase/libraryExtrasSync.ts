import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import type {
  BookReadingNote,
  LibraryPremiumExtrasState,
  ShelfCollection,
} from '@/src/engine/libraryPremiumExtras';
import {
  createDefaultLibraryExtras,
  sanitizeLibraryExtrasState,
} from '@/src/engine/libraryPremiumExtras';

const PENDING_EXTRAS_SYNC_PREFIX = 'lendora_pending_library_extras_sync_v1:';

function getPendingExtrasSyncKey(uid: string): string {
  return `${PENDING_EXTRAS_SYNC_PREFIX}${uid}`;
}

export function hasPendingLibraryExtrasCloudSync(uid: string): boolean {
  if (!uid || uid === 'guest_local' || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(getPendingExtrasSyncKey(uid)) === '1';
  } catch {
    return false;
  }
}

export function setPendingLibraryExtrasCloudSync(uid: string, pending: boolean): void {
  if (!uid || uid === 'guest_local' || typeof window === 'undefined') return;
  try {
    if (pending) {
      window.localStorage.setItem(getPendingExtrasSyncKey(uid), '1');
    } else {
      window.localStorage.removeItem(getPendingExtrasSyncKey(uid));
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

export function getLibraryExtrasCloudDocRef(uid: string) {
  return doc(db, 'users', uid, 'private', 'libraryExtras');
}

export function mergeLibraryExtrasStates(
  primary: LibraryPremiumExtrasState,
  secondary: LibraryPremiumExtrasState,
  targetAccountId: string
): LibraryPremiumExtrasState {
  const a = sanitizeLibraryExtrasState(primary, targetAccountId);
  const b = sanitizeLibraryExtrasState(secondary, targetAccountId);

  const collectionsById = new Map<string, ShelfCollection>();
  for (const col of [...a.collections, ...b.collections]) {
    const prev = collectionsById.get(col.id);
    if (!prev) {
      collectionsById.set(col.id, { ...col, bookIds: Array.from(new Set(col.bookIds)) });
    } else {
      const pickNewer = col.updatedAt >= prev.updatedAt ? col : prev;
      const other = col.updatedAt >= prev.updatedAt ? prev : col;
      collectionsById.set(col.id, {
        ...pickNewer,
        name: pickNewer.name || other.name,
        bookIds: Array.from(new Set([...pickNewer.bookIds, ...other.bookIds])),
        createdAt: prev.createdAt && col.createdAt ? (prev.createdAt < col.createdAt ? prev.createdAt : col.createdAt) : pickNewer.createdAt,
        updatedAt: col.updatedAt >= prev.updatedAt ? col.updatedAt : prev.updatedAt,
      });
    }
  }

  const bookIds = Array.from(
    new Set([...Object.keys(a.notesByBookId), ...Object.keys(b.notesByBookId)])
  );
  const notesByBookId: Record<string, BookReadingNote[]> = {};
  for (const bookId of bookIds) {
    const noteMap = new Map<string, BookReadingNote>();
    for (const note of [...(a.notesByBookId[bookId] ?? []), ...(b.notesByBookId[bookId] ?? [])]) {
      const existing = noteMap.get(note.id);
      if (!existing || note.updatedAt >= existing.updatedAt) {
        noteMap.set(note.id, note);
      }
    }
    const mergedNotes = Array.from(noteMap.values()).sort((x, y) =>
      y.updatedAt.localeCompare(x.updatedAt)
    );
    if (mergedNotes.length > 0) {
      notesByBookId[bookId] = mergedNotes;
    }
  }

  const updatedAt =
    a.updatedAt >= b.updatedAt ? a.updatedAt : b.updatedAt || new Date().toISOString();

  return sanitizeLibraryExtrasState(
    {
      ...createDefaultLibraryExtras(targetAccountId),
      version: 1,
      accountId: targetAccountId,
      collections: Array.from(collectionsById.values()),
      notesByBookId,
      updatedAt,
    },
    targetAccountId
  );
}

export async function pullAndMergeLibraryExtrasFromCloud(
  uid: string,
  localExtras: LibraryPremiumExtrasState
): Promise<LibraryPremiumExtrasState> {
  const sanitizedLocal = sanitizeLibraryExtrasState(localExtras, uid);
  if (!isVerifiedSignedInAs(uid)) {
    return sanitizedLocal;
  }
  try {
    const snap = await getDoc(getLibraryExtrasCloudDocRef(uid));
    if (!snap.exists()) {
      return sanitizedLocal;
    }
    const data = snap.data() as Record<string, unknown>;
    const rawExtras = (data?.extras ?? data) as Partial<LibraryPremiumExtrasState>;
    const cloudExtras = sanitizeLibraryExtrasState(rawExtras, uid);
    return mergeLibraryExtrasStates(cloudExtras, sanitizedLocal, uid);
  } catch {
    return sanitizedLocal;
  }
}

export async function pushLibraryExtrasToCloud(
  uid: string,
  extras: LibraryPremiumExtrasState
): Promise<boolean> {
  const sanitized = sanitizeLibraryExtrasState(extras, uid);
  if (!isVerifiedSignedInAs(uid)) {
    if (uid && uid !== 'guest_local') {
      setPendingLibraryExtrasCloudSync(uid, true);
    }
    return false;
  }
  try {
    await setDoc(
      getLibraryExtrasCloudDocRef(uid),
      {
        uid,
        extras: sanitized,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    setPendingLibraryExtrasCloudSync(uid, false);
    return true;
  } catch {
    setPendingLibraryExtrasCloudSync(uid, true);
    return false;
  }
}

export async function flushPendingLibraryExtrasSync(
  uid: string,
  extras: LibraryPremiumExtrasState
): Promise<boolean> {
  if (!isVerifiedSignedInAs(uid)) return false;
  if (!hasPendingLibraryExtrasCloudSync(uid)) return true;
  return pushLibraryExtrasToCloud(uid, extras);
}
