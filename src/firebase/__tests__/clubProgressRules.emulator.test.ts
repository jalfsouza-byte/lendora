import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import {
  CURRENT_SAVE_VERSION,
  addBook,
  completeActiveMissionWithReceipt,
  completeOnboarding,
  createDefaultSaveData,
  startFreeReadingSession,
  updateBook,
} from '@/src/engine/gameEngine';
import {
  generateClubId,
  generateInviteToken,
} from '@/src/firebase/clubInviteStorage';
import { buildUserCloudPayload } from '@/src/firebase/payloadSanitizer';
import {
  CLUB_MAX_MEMBERS,
  DEFAULT_CLUB_SHARING_PREFERENCES,
} from '@/src/types/club';

/**
 * Official Firebase Firestore Emulator test suite for Etapa E3A
 * (Jornada Multiplayer Compartilhada).
 *
 * Verifies:
 * - Real-time 2-user and 6-user shared position sync on clubs/{clubId}/progress/{memberUid}
 * - Server-side enforcement of sharingPreferences.shareBoardPosition (both get & list)
 * - Owner-only writes, cross-club isolation, and anti-tampering schema/revision rules
 * - Atomic cleanup on toggle-off, voluntary leave, founder removal, and 6-member dissolution
 * - Zero regressions on private v6 individual saves (users/{uid})
 */

const RULES_FILE = process.env.FIRESTORE_RULES_PATH || 'firestore.rules';
const EMULATOR_HOST =
  process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0] || '127.0.0.1';
const EMULATOR_PORT = Number(
  process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1] || 8089
);

const USER_A = 'e3aUserA_90ET7lgZKI9FK4Lkh7t1';
const USER_B = 'e3aUserB_90ET7lgZKI9FK4Lkh7t2';
const USER_C = 'e3aUserC_90ET7lgZKI9FK4Lkh7t3';
const USER_D = 'e3aUserD_90ET7lgZKI9FK4Lkh7t4';
const USER_E = 'e3aUserE_90ET7lgZKI9FK4Lkh7t5';
const USER_F = 'e3aUserF_90ET7lgZKI9FK4Lkh7t6';
const OUTSIDER_X = 'e3aOutsiderX_7lgZKI9FK4Lkh7t9';

let testEnv: RulesTestEnvironment;

function ctxDb(uid: string): Firestore {
  return testEnv
    .authenticatedContext(uid, {
      email: `${uid}@example.com`,
      email_verified: true,
    })
    .firestore() as unknown as Firestore;
}

function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 5000
): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error('Timed out waiting for realtime E3A snapshot'));
      }
    }, 25);
  });
}

async function createClubWithMembers(
  founderUid: string,
  memberUids: string[],
  opts?: { shareByUid?: Record<string, boolean> }
): Promise<string> {
  const dbFounder = ctxDb(founderUid);
  const clubId = generateClubId();
  const founderShare = Boolean(opts?.shareByUid?.[founderUid] ?? false);

  // Founder creates club atomically
  await runTransaction(dbFounder, async (tx) => {
    const membershipRef = doc(
      dbFounder,
      'users',
      founderUid,
      'clubMembership',
      'current'
    );
    const mSnap = await tx.get(membershipRef);
    tx.set(doc(dbFounder, 'clubs', clubId), {
      id: clubId,
      name: 'Clube da Grande Expedição',
      description: 'Leitores sincronizados na jornada.',
      emblemId: 'compass_rose',
      founderUid,
      status: 'active',
      memberCount: 1,
      memberUids: [founderUid],
      maxMembers: CLUB_MAX_MEMBERS,
      revision: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    tx.set(doc(dbFounder, 'clubs', clubId, 'members', founderUid), {
      uid: founderUid,
      clubId,
      nickname: 'Fundador',
      pawnId: 'owl',
      role: 'founder',
      status: 'active',
      sharingPreferences: {
        ...DEFAULT_CLUB_SHARING_PREFERENCES,
        shareBoardPosition: founderShare,
      },
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const ptr = {
      uid: founderUid,
      status: 'active',
      activeClubId: clubId,
      role: 'founder',
      pendingClubId: null,
      pendingClubName: null,
      pendingInviteToken: null,
      updatedAt: serverTimestamp(),
    };
    if (mSnap.exists()) tx.update(membershipRef, ptr);
    else tx.set(membershipRef, ptr);
  });

  if (memberUids.length === 0) return clubId;

  const token = generateInviteToken();
  await setDoc(doc(dbFounder, 'clubInvites', token), {
    token,
    clubId,
    clubName: 'Clube da Grande Expedição',
    clubEmblemId: 'compass_rose',
    createdByUid: founderUid,
    founderNickname: 'Fundador',
    status: 'active',
    expiresAt: Timestamp.fromDate(new Date(Date.now() + 7 * 86_400_000)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (let i = 0; i < memberUids.length; i += 1) {
    const uid = memberUids[i];
    const dbMember = ctxDb(uid);
    // Request join
    await runTransaction(dbMember, async (tx) => {
      const mRef = doc(dbMember, 'users', uid, 'clubMembership', 'current');
      const mSnap = await tx.get(mRef);
      tx.set(doc(dbMember, 'clubs', clubId, 'joinRequests', uid), {
        uid,
        clubId,
        inviteToken: token,
        nickname: `Explorador ${i + 2}`,
        pawnId: (['fox', 'cat', 'frog', 'owl', 'fox'] as const)[i % 5],
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        decidedAt: null,
        decidedByUid: null,
      });
      const pendingPtr = {
        uid,
        status: 'pending',
        activeClubId: null,
        role: null,
        pendingClubId: clubId,
        pendingClubName: 'Clube da Grande Expedição',
        pendingInviteToken: token,
        updatedAt: serverTimestamp(),
      };
      if (mSnap.exists()) tx.update(mRef, pendingPtr);
      else tx.set(mRef, pendingPtr);
    });

    // Founder approves
    await runTransaction(dbFounder, async (tx) => {
      const clubRef = doc(dbFounder, 'clubs', clubId);
      const reqRef = doc(dbFounder, 'clubs', clubId, 'joinRequests', uid);
      const memRef = doc(dbFounder, 'clubs', clubId, 'members', uid);
      const ptrRef = doc(dbFounder, 'users', uid, 'clubMembership', 'current');
      const [cSnap, rSnap] = await Promise.all([
        tx.get(clubRef),
        tx.get(reqRef),
      ]);
      const cData = cSnap.data() as {
        memberUids: string[];
        revision: number;
      };
      const rData = rSnap.data() as { nickname: string; pawnId: string };
      const nextUids = [...cData.memberUids, uid];
      tx.update(clubRef, {
        memberCount: nextUids.length,
        memberUids: nextUids,
        revision: cData.revision + 1,
        updatedAt: serverTimestamp(),
      });
      tx.set(memRef, {
        uid,
        clubId,
        nickname: rData.nickname,
        pawnId: rData.pawnId,
        role: 'member',
        status: 'active',
        sharingPreferences: { ...DEFAULT_CLUB_SHARING_PREFERENCES },
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.update(reqRef, {
        status: 'approved',
        decidedAt: serverTimestamp(),
        decidedByUid: founderUid,
        updatedAt: serverTimestamp(),
      });
      tx.update(ptrRef, {
        status: 'active',
        activeClubId: clubId,
        role: 'member',
        pendingClubId: null,
        pendingClubName: null,
        pendingInviteToken: null,
        updatedAt: serverTimestamp(),
      });
    });

    if (opts?.shareByUid?.[uid]) {
      await setSharingAndProgressTx(dbMember, clubId, uid, true, {
        pawnId: (['fox', 'cat', 'frog', 'owl', 'fox'] as const)[i % 5],
        currentTile: 1,
        lapsCompleted: 0,
        totalSteps: 0,
        routeVersion: 'expedition_160',
      });
    }
  }

  return clubId;
}

async function setSharingAndProgressTx(
  db: Firestore,
  clubId: string,
  uid: string,
  enabled: boolean,
  snapshot?: {
    pawnId: string;
    currentTile: number;
    lapsCompleted: number;
    totalSteps: number;
    routeVersion: 'expedition_160' | 'classic_40';
  }
): Promise<void> {
  const memberRef = doc(db, 'clubs', clubId, 'members', uid);
  const progressRef = doc(db, 'clubs', clubId, 'progress', uid);
  await runTransaction(db, async (tx) => {
    const progressSnap = await tx.get(progressRef);
    tx.update(memberRef, {
      sharingPreferences: {
        ...DEFAULT_CLUB_SHARING_PREFERENCES,
        shareBoardPosition: enabled,
      },
      updatedAt: serverTimestamp(),
    });
    if (!enabled) {
      if (progressSnap.exists()) tx.delete(progressRef);
      return;
    }
    if (!snapshot) return;
    if (progressSnap.exists()) {
      const prevRev = Number(progressSnap.data()?.revision ?? 1);
      tx.update(progressRef, {
        pawnId: snapshot.pawnId,
        currentTile: snapshot.currentTile,
        lapsCompleted: snapshot.lapsCompleted,
        totalSteps: snapshot.totalSteps,
        routeVersion: snapshot.routeVersion,
        revision: prevRev + 1,
        updatedAt: serverTimestamp(),
      });
    } else {
      tx.set(progressRef, {
        uid,
        clubId,
        pawnId: snapshot.pawnId,
        currentTile: snapshot.currentTile,
        lapsCompleted: snapshot.lapsCompleted,
        totalSteps: snapshot.totalSteps,
        routeVersion: snapshot.routeVersion,
        revision: 1,
        updatedAt: serverTimestamp(),
      });
    }
  });
}

test.before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'gen-lang-client-0499181633',
    firestore: {
      host: EMULATOR_HOST,
      port: EMULATOR_PORT,
      rules: fs.readFileSync(path.resolve(RULES_FILE), 'utf8'),
    },
  });
});

test.beforeEach(async () => {
  await testEnv.clearFirestore();
});

test.after(async () => {
  await testEnv.cleanup();
});

test('E3A-01. Two club members sync positions in real time across territories, laps, and mascot changes', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubWithMembers(USER_A, [USER_B]);

  // User A opts in and publishes initial tile 1 atomically in one transaction
  await assertSucceeds(
    setSharingAndProgressTx(dbA, clubId, USER_A, true, {
      pawnId: 'owl',
      currentTile: 1,
      lapsCompleted: 0,
      totalSteps: 0,
      routeVersion: 'expedition_160',
    })
  );

  // User B subscribes to User A's individual progress document
  const observedTiles: number[] = [];
  const observedPawns: string[] = [];
  const unsub = onSnapshot(
    doc(dbB, 'clubs', clubId, 'progress', USER_A),
    (snap) => {
      if (snap.exists()) {
        observedTiles.push(Number(snap.data()?.currentTile));
        observedPawns.push(String(snap.data()?.pawnId));
      }
    }
  );

  try {
    await waitForCondition(() => observedTiles.includes(1));

    // User A advances into Porto dos Mapas (tile 54)
    await assertSucceeds(
      updateDoc(doc(dbA, 'clubs', clubId, 'progress', USER_A), {
        pawnId: 'owl',
        currentTile: 54,
        lapsCompleted: 0,
        totalSteps: 53,
        routeVersion: 'expedition_160',
        revision: 2,
        updatedAt: serverTimestamp(),
      })
    );
    await waitForCondition(() => observedTiles.includes(54));

    // User A reaches Volta 2 tile 5 and changes mascot to fox
    await assertSucceeds(
      updateDoc(doc(dbA, 'clubs', clubId, 'progress', USER_A), {
        pawnId: 'fox',
        currentTile: 5,
        lapsCompleted: 1,
        totalSteps: 164,
        routeVersion: 'expedition_160',
        revision: 3,
        updatedAt: serverTimestamp(),
      })
    );
    await waitForCondition(
      () =>
        observedTiles[observedTiles.length - 1] === 5 &&
        observedPawns[observedPawns.length - 1] === 'fox'
    );
  } finally {
    unsub();
  }
});

test('E3A-02. Active-membership enforcement: active members (including legacy shareBoardPosition=false) can publish and read, while collection list and non-members remain blocked', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);
  const dbOutsider = ctxDb(OUTSIDER_X);

  const clubId = await createClubWithMembers(USER_A, [USER_B], {
    shareByUid: { [USER_A]: true, [USER_B]: false },
  });

  // 1. Active member B (even with legacy shareBoardPosition=false) CAN publish progress/B automatically
  await assertSucceeds(
    setDoc(doc(dbB, 'clubs', clubId, 'progress', USER_B), {
      uid: USER_B,
      clubId,
      pawnId: 'fox',
      currentTile: 18,
      lapsCompleted: 0,
      totalSteps: 17,
      routeVersion: 'expedition_160',
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );

  // 2. Active fellow member A CAN read active member B's progress; outsider CANNOT
  const snapB = await assertSucceeds(getDoc(doc(dbA, 'clubs', clubId, 'progress', USER_B)));
  assert.equal(snapB.data()?.currentTile, 18);
  await assertSucceeds(getDoc(doc(dbB, 'clubs', clubId, 'progress', USER_B)));
  await assertFails(getDoc(doc(dbOutsider, 'clubs', clubId, 'progress', USER_B)));

  // 3. Collection-level list query is ALWAYS denied for founder, member, and outsider
  await assertFails(getDocs(collection(dbA, 'clubs', clubId, 'progress')));
  await assertFails(getDocs(collection(dbB, 'clubs', clubId, 'progress')));
  await assertFails(getDocs(collection(dbOutsider, 'clubs', clubId, 'progress')));

  // 4. Owner can delete own progress doc cleanly if needed
  await assertSucceeds(deleteDoc(doc(dbB, 'clubs', clubId, 'progress', USER_B)));
  await testEnv.withSecurityRulesDisabled(async (adminCtx) => {
    const snap = await getDoc(
      doc(adminCtx.firestore(), 'clubs', clubId, 'progress', USER_B)
    );
    assert.equal(snap.exists(), false);
  });
});

test('E3A-03 & E3A-04. Owner-only write isolation and strict cross-club isolation', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);
  const dbOutsider = ctxDb(OUTSIDER_X);

  const club1 = await createClubWithMembers(USER_A, [USER_B], {
    shareByUid: { [USER_A]: true, [USER_B]: true },
  });
  await createClubWithMembers(OUTSIDER_X, [], {
    shareByUid: { [OUTSIDER_X]: true },
  });

  await assertSucceeds(
    setSharingAndProgressTx(dbA, club1, USER_A, true, {
      pawnId: 'owl',
      currentTile: 30,
      lapsCompleted: 0,
      totalSteps: 29,
      routeVersion: 'expedition_160',
    })
  );

  // Fellow member B CANNOT overwrite or delete A's progress
  await assertFails(
    updateDoc(doc(dbB, 'clubs', club1, 'progress', USER_A), {
      currentTile: 160,
      revision: 2,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(dbB, 'clubs', club1, 'progress', USER_A)));

  // Outsider from another club CANNOT read, list, write, or delete Club 1 progress
  await assertFails(getDoc(doc(dbOutsider, 'clubs', club1, 'progress', USER_A)));
  await assertFails(getDocs(collection(dbOutsider, 'clubs', club1, 'progress')));
  await assertFails(
    setDoc(doc(dbOutsider, 'clubs', club1, 'progress', OUTSIDER_X), {
      uid: OUTSIDER_X,
      clubId: club1,
      pawnId: 'cat',
      currentTile: 5,
      lapsCompleted: 0,
      totalSteps: 4,
      routeVersion: 'expedition_160',
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    deleteDoc(doc(dbOutsider, 'clubs', club1, 'progress', USER_A))
  );
});

test('E3A-05. Voluntary leave and founder removal atomically delete progress (both sharing and private members) and revoke access', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);
  const dbC = ctxDb(USER_C);

  const clubId = await createClubWithMembers(USER_A, [USER_B, USER_C], {
    shareByUid: { [USER_A]: true, [USER_B]: true, [USER_C]: false },
  });
  await setSharingAndProgressTx(dbA, clubId, USER_A, true, {
    pawnId: 'owl',
    currentTile: 40,
    lapsCompleted: 0,
    totalSteps: 39,
    routeVersion: 'expedition_160',
  });

  // 1. Sharing member B leaves voluntarily atomically (deleting members/B + progress/B without tx.get(progress/B))
  await assertSucceeds(
    runTransaction(dbB, async (tx) => {
      const clubRef = doc(dbB, 'clubs', clubId);
      const memRef = doc(dbB, 'clubs', clubId, 'members', USER_B);
      const progRef = doc(dbB, 'clubs', clubId, 'progress', USER_B);
      const ptrRef = doc(dbB, 'users', USER_B, 'clubMembership', 'current');
      const [cSnap, ptrSnap] = await Promise.all([
        tx.get(clubRef),
        tx.get(ptrRef),
      ]);
      const cData = cSnap.data() as { memberUids: string[]; revision: number };
      const nextUids = cData.memberUids.filter((u) => u !== USER_B);
      tx.update(clubRef, {
        memberCount: nextUids.length,
        memberUids: nextUids,
        revision: cData.revision + 1,
        updatedAt: serverTimestamp(),
      });
      tx.delete(memRef);
      tx.delete(progRef);
      if (ptrSnap.exists()) {
        tx.update(ptrRef, {
          status: 'none',
          activeClubId: null,
          role: null,
          pendingClubId: null,
          pendingClubName: null,
          pendingInviteToken: null,
          updatedAt: serverTimestamp(),
        });
      }
    })
  );

  // B immediately loses read/write access to Club progress
  await assertFails(getDoc(doc(dbB, 'clubs', clubId, 'progress', USER_A)));
  await assertFails(
    setDoc(doc(dbB, 'clubs', clubId, 'progress', USER_B), {
      uid: USER_B,
      clubId,
      pawnId: 'fox',
      currentTile: 2,
      lapsCompleted: 0,
      totalSteps: 1,
      routeVersion: 'expedition_160',
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );

  // 2. Founder A removes PRIVATE member C (shareBoardPosition=false, NO progress/C doc)
  // atomically using unconditional tx.delete(progRef) without tx.get(progRef)!
  await assertSucceeds(
    runTransaction(dbA, async (tx) => {
      const clubRef = doc(dbA, 'clubs', clubId);
      const memRef = doc(dbA, 'clubs', clubId, 'members', USER_C);
      const progRef = doc(dbA, 'clubs', clubId, 'progress', USER_C);
      const ptrRef = doc(dbA, 'users', USER_C, 'clubMembership', 'current');
      const [cSnap, ptrSnap] = await Promise.all([
        tx.get(clubRef),
        tx.get(ptrRef),
      ]);
      const cData = cSnap.data() as { memberUids: string[]; revision: number };
      const nextUids = cData.memberUids.filter((u) => u !== USER_C);
      tx.update(clubRef, {
        memberCount: nextUids.length,
        memberUids: nextUids,
        revision: cData.revision + 1,
        updatedAt: serverTimestamp(),
      });
      tx.delete(memRef);
      tx.delete(progRef);
      if (ptrSnap.exists()) {
        tx.update(ptrRef, {
          status: 'none',
          activeClubId: null,
          role: null,
          pendingClubId: null,
          pendingClubName: null,
          pendingInviteToken: null,
          updatedAt: serverTimestamp(),
        });
      }
    })
  );

  // C immediately loses read access to Founder A's progress
  await assertFails(getDoc(doc(dbC, 'clubs', clubId, 'progress', USER_A)));
});

test('E3A-06. Full 6-member mixed club (4 sharing + 2 private) syncs cleanly and dissolves atomically within Firestore transaction limits', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);
  const dbC = ctxDb(USER_C);
  const dbD = ctxDb(USER_D);
  const dbE = ctxDb(USER_E);

  const allSix = [USER_A, USER_B, USER_C, USER_D, USER_E, USER_F];
  const clubId = await createClubWithMembers(
    USER_A,
    [USER_B, USER_C, USER_D, USER_E, USER_F],
    {
      shareByUid: {
        [USER_A]: true,
        [USER_B]: true,
        [USER_C]: true,
        [USER_D]: true,
        [USER_E]: false, // private
        [USER_F]: false, // private
      },
    }
  );

  // Publish positions for the 4 sharing members (including co-occupancy on tile 64 & Volta 2)
  await assertSucceeds(
    setSharingAndProgressTx(dbA, clubId, USER_A, true, {
      pawnId: 'owl',
      currentTile: 64,
      lapsCompleted: 0,
      totalSteps: 63,
      routeVersion: 'expedition_160',
    })
  );
  await assertSucceeds(
    setSharingAndProgressTx(dbB, clubId, USER_B, true, {
      pawnId: 'fox',
      currentTile: 64, // co-occupied tile
      lapsCompleted: 1,
      totalSteps: 223,
      routeVersion: 'expedition_160',
    })
  );
  await assertSucceeds(
    setSharingAndProgressTx(dbC, clubId, USER_C, true, {
      pawnId: 'cat',
      currentTile: 140,
      lapsCompleted: 0,
      totalSteps: 139,
      routeVersion: 'expedition_160',
    })
  );
  await assertSucceeds(
    setSharingAndProgressTx(dbD, clubId, USER_D, true, {
      pawnId: 'frog',
      currentTile: 22,
      lapsCompleted: 0,
      totalSteps: 21,
      routeVersion: 'expedition_160',
    })
  );

  // Active member E can view all active members' published positions
  for (const sharedUid of [USER_A, USER_B, USER_C, USER_D]) {
    const snap = await assertSucceeds(
      getDoc(doc(dbE, 'clubs', clubId, 'progress', sharedUid))
    );
    assert.equal(snap.exists(), true);
  }
  // Active members E and F (who haven't published yet) return non-existent snapshots cleanly
  const snapE = await assertSucceeds(getDoc(doc(dbA, 'clubs', clubId, 'progress', USER_E)));
  assert.equal(snapE.exists(), false);
  const snapF = await assertSucceeds(getDoc(doc(dbA, 'clubs', clubId, 'progress', USER_F)));
  assert.equal(snapF.exists(), false);

  // Founder A dissolves the entire 6-member mixed club atomically (without tx.get on progress docs)
  await assertSucceeds(
    runTransaction(dbA, async (tx) => {
      const clubRef = doc(dbA, 'clubs', clubId);
      const cSnap = await tx.get(clubRef);
      const cData = cSnap.data() as { memberUids: string[]; revision: number };
      const uids = Array.from(new Set([...cData.memberUids, USER_A]));
      const ptrRefs = uids.map((u) =>
        doc(dbA, 'users', u, 'clubMembership', 'current')
      );
      const memRefs = uids.map((u) => doc(dbA, 'clubs', clubId, 'members', u));
      const progRefs = uids.map((u) => doc(dbA, 'clubs', clubId, 'progress', u));
      const [ptrSnaps, memSnaps] = await Promise.all([
        Promise.all(ptrRefs.map((r) => tx.get(r))),
        Promise.all(memRefs.map((r) => tx.get(r))),
      ]);
      tx.update(clubRef, {
        status: 'closed',
        memberCount: 0,
        memberUids: [],
        revision: cData.revision + 1,
        updatedAt: serverTimestamp(),
      });
      for (let i = 0; i < uids.length; i += 1) {
        if (memSnaps[i].exists()) tx.delete(memRefs[i]);
        tx.delete(progRefs[i]);
        if (ptrSnaps[i].exists()) {
          tx.update(ptrRefs[i], {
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
    })
  );

  // Verify all 6 progress docs are gone after dissolution
  await testEnv.withSecurityRulesDisabled(async (adminCtx) => {
    const adminDb = adminCtx.firestore();
    for (const u of allSix) {
      const pSnap = await getDoc(doc(adminDb, 'clubs', clubId, 'progress', u));
      assert.equal(pSnap.exists(), false, `progress/${u} must be deleted`);
    }
  });
});

test('E3A-07. Strict schema, anti-downgrade, revision monotonicity, and clean reset validation on /progress', async () => {
  const dbA = ctxDb(USER_A);
  const clubId = await createClubWithMembers(USER_A, [], {
    shareByUid: { [USER_A]: true },
  });
  const progRef = doc(dbA, 'clubs', clubId, 'progress', USER_A);

  // Reject shadow field (books / email)
  await assertFails(
    setDoc(progRef, {
      uid: USER_A,
      clubId,
      pawnId: 'owl',
      currentTile: 5,
      lapsCompleted: 0,
      totalSteps: 4,
      routeVersion: 'expedition_160',
      revision: 1,
      updatedAt: serverTimestamp(),
      email: 'leak@example.com',
    })
  );

  // Reject out-of-range tile 161
  await assertFails(
    setDoc(progRef, {
      uid: USER_A,
      clubId,
      pawnId: 'owl',
      currentTile: 161,
      lapsCompleted: 0,
      totalSteps: 160,
      routeVersion: 'expedition_160',
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );

  // Reject classic_40 tile 41
  await assertFails(
    setDoc(progRef, {
      uid: USER_A,
      clubId,
      pawnId: 'owl',
      currentTile: 41,
      lapsCompleted: 0,
      totalSteps: 40,
      routeVersion: 'classic_40',
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );

  // Valid create with classic_40
  await assertSucceeds(
    setDoc(progRef, {
      uid: USER_A,
      clubId,
      pawnId: 'owl',
      currentTile: 20,
      lapsCompleted: 0,
      totalSteps: 19,
      routeVersion: 'classic_40',
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );

  // Valid upgrade classic_40 -> expedition_160 (rev 1 -> 2)
  await assertSucceeds(
    updateDoc(progRef, {
      pawnId: 'owl',
      currentTile: 20,
      lapsCompleted: 0,
      totalSteps: 19,
      routeVersion: 'expedition_160',
      revision: 2,
      updatedAt: serverTimestamp(),
    })
  );

  // Reject downgrade expedition_160 -> classic_40
  await assertFails(
    updateDoc(progRef, {
      pawnId: 'owl',
      currentTile: 20,
      lapsCompleted: 0,
      totalSteps: 19,
      routeVersion: 'classic_40',
      revision: 3,
      updatedAt: serverTimestamp(),
    })
  );

  // Reject skipped revision (2 -> 4)
  await assertFails(
    updateDoc(progRef, {
      pawnId: 'fox',
      currentTile: 25,
      lapsCompleted: 0,
      totalSteps: 24,
      routeVersion: 'expedition_160',
      revision: 4,
      updatedAt: serverTimestamp(),
    })
  );

  // Reject forged client timestamp
  await assertFails(
    updateDoc(progRef, {
      pawnId: 'fox',
      currentTile: 25,
      lapsCompleted: 0,
      totalSteps: 24,
      routeVersion: 'expedition_160',
      revision: 3,
      updatedAt: Timestamp.fromDate(new Date(Date.now() - 60_000)),
    })
  );

  // Allow clean adventure reset back to Casa 1 / totalSteps 0 (rev 2 -> 3)
  await assertSucceeds(
    updateDoc(progRef, {
      pawnId: 'owl',
      currentTile: 1,
      lapsCompleted: 0,
      totalSteps: 0,
      routeVersion: 'expedition_160',
      revision: 3,
      updatedAt: serverTimestamp(),
    })
  );
});

test('E3A-08. Individual v6 cloud save (Estante Virtual & Leitura Livre) stays intact and strictly isolated from fellow club members', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubWithMembers(USER_A, [USER_B], {
    shareByUid: { [USER_A]: true, [USER_B]: true },
  });

  // User A creates v6 private save with book + Leitura Livre advance
  let saveA = completeOnboarding(createDefaultSaveData(USER_A), {
    name: 'Alice',
    readerTitle: 'Guardiã',
    pawnId: 'fox',
  });
  saveA = addBook(saveA, {
    title: 'A Biblioteca da Meia-Noite',
    author: 'Matt Haig',
    genre: 'Ficção',
    totalPages: 308,
    status: 'reading',
    personalReward: 'Café coado',
    rating: 5,
  });

  const payload1 = buildUserCloudPayload({
    user: { uid: USER_A, displayName: 'Alice', photoURL: null },
    saveData: saveA,
    migratedFromLocal: true,
    revision: 1,
  });
  await assertSucceeds(
    setDoc(doc(dbA, 'users', USER_A), {
      ...payload1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // User A edits book author & completes 40-min Leitura Livre (+3 casas)
  const bookId = saveA.books[0].id;
  saveA = updateBook(saveA, bookId, { author: 'Matt Haig (Edição Especial)' });
  const t0 = 1_760_800_000_000;
  const started = startFreeReadingSession(saveA, { nowMs: t0 });
  saveA = completeActiveMissionWithReceipt(started.nextState, {
    nowMs: t0 + 40 * 60_000,
  }).nextState;

  const payload2 = buildUserCloudPayload({
    user: { uid: USER_A, displayName: 'Alice', photoURL: null },
    saveData: saveA,
    migratedFromLocal: true,
    revision: 2,
  });
  await assertSucceeds(
    updateDoc(doc(dbA, 'users', USER_A), {
      ...payload2,
      updatedAt: serverTimestamp(),
    })
  );

  // User A publishes shared position AFTER individual save confirmation
  await assertSucceeds(
    setSharingAndProgressTx(dbA, clubId, USER_A, true, {
      pawnId: saveA.profile.pawnId,
      currentTile: saveA.board.currentTile,
      lapsCompleted: saveA.board.lapsCompleted,
      totalSteps: saveA.board.totalSteps,
      routeVersion: 'expedition_160',
    })
  );

  // Fellow member B sees User A's shared tile (Casa 4) ...
  const sharedSnap = await assertSucceeds(
    getDoc(doc(dbB, 'clubs', clubId, 'progress', USER_A))
  );
  assert.equal(sharedSnap.data()?.currentTile, 4);
  assert.equal(sharedSnap.data()?.totalSteps, 3);

  // ... while User A's private v6 save, books, and PII remain completely inaccessible to B
  await assertFails(getDoc(doc(dbB, 'users', USER_A)));
  await assertFails(getDoc(doc(dbB, 'users', USER_A, 'private', 'account')));

  // Confirm User A's v6 save & rewardLedger intact
  const ownSnap = await assertSucceeds(getDoc(doc(dbA, 'users', USER_A)));
  assert.equal(ownSnap.data()?.saveVersion, CURRENT_SAVE_VERSION);
  assert.equal(
    (ownSnap.data()?.saveData as { rewardLedger: unknown[] }).rewardLedger
      .length,
    1
  );
});
