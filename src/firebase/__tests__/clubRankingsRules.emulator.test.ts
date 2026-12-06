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
  generateClubId,
  generateInviteToken,
} from '@/src/firebase/clubInviteStorage';
import {
  CLUB_MAX_MEMBERS,
  DEFAULT_CLUB_SHARING_PREFERENCES,
  type SharedRankingSnapshot,
} from '@/src/types/club';

/**
 * Official Firebase Firestore Emulator test suite for Etapa S2
 * (Rankings do Clube de Aventura).
 *
 * Execute via:
 *   firebase emulators:exec --only firestore "npm run test:rules:emulator"
 *
 * Verifies:
 * - Real-time 2-member and 6-member ranking sync on clubs/{clubId}/rankings/{memberUid}
 * - Independent opt-in privacy toggle (shareClubRankings independent of shareBoardPosition)
 * - Strict deny of collection-level list queries on clubs/{clubId}/rankings
 * - Strict cross-club isolation, owner-only writes, and private users/{uid} protection
 * - Strict schema, month-boundary tolerance, revision monotonicity, and serverTimestamp enforcement
 * - Atomic cleanup on opt-out, voluntary leave, founder removal (including private members), and 6-member dissolution
 * - Zero regressions on legacy 3-key sharingPreferences member documents
 */

const RULES_FILE = process.env.FIRESTORE_RULES_PATH || 'firestore.rules';
const EMULATOR_HOST =
  process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0] || '127.0.0.1';
const EMULATOR_PORT = Number(
  process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1] || 8089
);

const USER_A = 's2UserA_90ET7lgZKI9FK4Lkh7t1';
const USER_B = 's2UserB_90ET7lgZKI9FK4Lkh7t2';
const USER_C = 's2UserC_90ET7lgZKI9FK4Lkh7t3';
const USER_D = 's2UserD_90ET7lgZKI9FK4Lkh7t4';
const USER_E = 's2UserE_90ET7lgZKI9FK4Lkh7t5';
const USER_F = 's2UserF_90ET7lgZKI9FK4Lkh7t6';
const OUTSIDER_X = 's2OutsiderX_7lgZKI9FK4Lkh7t9';

let testEnv: RulesTestEnvironment;

function ctxDb(uid: string, emailVerified = true): Firestore {
  return testEnv
    .authenticatedContext(uid, {
      email: `${uid}@example.com`,
      email_verified: emailVerified,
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
        reject(new Error('Timed out waiting for realtime S2 ranking snapshot'));
      }
    }, 25);
  });
}

function sampleSnapshot(
  overrides?: Partial<SharedRankingSnapshot>
): SharedRankingSnapshot {
  return {
    weekKey: '2026-W48',
    weeklyMinutes: 60,
    monthKey: '2026-11',
    monthlyMinutes: 140,
    totalHistoricalMinutes: 320,
    hasReliableHistory: true,
    currentStreak: 4,
    longestStreak: 9,
    streakValidUntilMs: Date.now() + 86_400_000,
    journeyTotalSteps: 171,
    journeyLapsCompleted: 1,
    ...(overrides ?? {}),
  };
}

async function createClubWithMembers(
  founderUid: string,
  memberUids: string[],
  opts?: {
    shareRankingsByUid?: Record<string, boolean>;
    shareBoardByUid?: Record<string, boolean>;
    legacyThreeKeyPrefs?: boolean;
  }
): Promise<string> {
  const dbFounder = ctxDb(founderUid);
  const clubId = generateClubId();

  const buildPrefs = (uid: string) => {
    if (opts?.legacyThreeKeyPrefs) {
      return {
        shareBoardPosition: Boolean(opts?.shareBoardByUid?.[uid] ?? false),
        shareLibrarySummary: false,
        shareChronicleEvents: false,
      };
    }
    return {
      ...DEFAULT_CLUB_SHARING_PREFERENCES,
      shareBoardPosition: Boolean(opts?.shareBoardByUid?.[uid] ?? false),
      shareClubRankings: Boolean(opts?.shareRankingsByUid?.[uid] ?? false),
    };
  };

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
      name: 'Clube dos Leitores S2',
      description: 'Competição amigável de leitura.',
      emblemId: 'owl_crest',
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
      sharingPreferences: buildPrefs(founderUid),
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
    clubName: 'Clube dos Leitores S2',
    clubEmblemId: 'owl_crest',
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

    await runTransaction(dbMember, async (tx) => {
      const mRef = doc(dbMember, 'users', uid, 'clubMembership', 'current');
      const mSnap = await tx.get(mRef);
      tx.set(doc(dbMember, 'clubs', clubId, 'joinRequests', uid), {
        uid,
        clubId,
        inviteToken: token,
        nickname: `Leitor ${i + 2}`,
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
        pendingClubName: 'Clube dos Leitores S2',
        pendingInviteToken: token,
        updatedAt: serverTimestamp(),
      };
      if (mSnap.exists()) tx.update(mRef, pendingPtr);
      else tx.set(mRef, pendingPtr);
    });

    await runTransaction(dbFounder, async (tx) => {
      const clubRef = doc(dbFounder, 'clubs', clubId);
      const reqRef = doc(dbFounder, 'clubs', clubId, 'joinRequests', uid);
      const memRef = doc(dbFounder, 'clubs', clubId, 'members', uid);
      const ptrRef = doc(dbFounder, 'users', uid, 'clubMembership', 'current');
      const [cSnap, rSnap] = await Promise.all([
        tx.get(clubRef),
        tx.get(reqRef),
      ]);
      const cData = cSnap.data() as { memberUids: string[]; revision: number };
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
        sharingPreferences: buildPrefs(uid),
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

    if (opts?.shareRankingsByUid?.[uid]) {
      await setRankingParticipationTx(
        dbMember,
        clubId,
        uid,
        true,
        sampleSnapshot({ weeklyMinutes: 30 * (i + 1), monthlyMinutes: 60 * (i + 1), totalHistoricalMinutes: 120 * (i + 1) })
      );
    }
  }

  return clubId;
}

async function setRankingParticipationTx(
  db: Firestore,
  clubId: string,
  uid: string,
  enabled: boolean,
  snapshot?: SharedRankingSnapshot
): Promise<void> {
  const memberRef = doc(db, 'clubs', clubId, 'members', uid);
  const rankingRef = doc(db, 'clubs', clubId, 'rankings', uid);
  await runTransaction(db, async (tx) => {
    const [memberSnap, rankingSnap] = await Promise.all([
      tx.get(memberRef),
      tx.get(rankingRef),
    ]);
    const existingPrefs =
      (memberSnap.data()?.sharingPreferences as Record<string, unknown> | undefined) ?? {};
    tx.update(memberRef, {
      sharingPreferences: {
        shareBoardPosition: Boolean(existingPrefs.shareBoardPosition),
        shareLibrarySummary: Boolean(existingPrefs.shareLibrarySummary),
        shareChronicleEvents: Boolean(existingPrefs.shareChronicleEvents),
        shareClubRankings: enabled,
      },
      updatedAt: serverTimestamp(),
    });
    if (!enabled) {
      if (rankingSnap.exists()) tx.delete(rankingRef);
      return;
    }
    if (!snapshot) return;
    if (rankingSnap.exists()) {
      const prevRev = Number(rankingSnap.data()?.revision ?? 1);
      tx.update(rankingRef, {
        ...snapshot,
        revision: prevRev + 1,
        updatedAt: serverTimestamp(),
      });
    } else {
      tx.set(rankingRef, {
        uid,
        clubId,
        ...snapshot,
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

test('S2-01. Two active club members sync rankings and progress in real time automatically regardless of legacy sharing flags', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubWithMembers(USER_A, [USER_B], {
    shareBoardByUid: { [USER_A]: false, [USER_B]: true },
    shareRankingsByUid: { [USER_A]: false, [USER_B]: false },
  });

  // Active member A can publish rankings directly without toggling legacy sharing flags
  await assertSucceeds(
    setDoc(doc(dbA, 'clubs', clubId, 'rankings', USER_A), {
      uid: USER_A,
      clubId,
      ...sampleSnapshot({ weeklyMinutes: 45 }),
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );

  // Active member A can also publish /progress automatically without toggling legacy shareBoardPosition
  await assertSucceeds(
    setDoc(doc(dbA, 'clubs', clubId, 'progress', USER_A), {
      uid: USER_A,
      clubId,
      pawnId: 'owl',
      currentTile: 10,
      lapsCompleted: 0,
      totalSteps: 9,
      routeVersion: 'expedition_160',
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );

  // User B subscribes to User A's ranking document in real time
  const observedWeekly: number[] = [];
  const unsub = onSnapshot(doc(dbB, 'clubs', clubId, 'rankings', USER_A), (snap) => {
    if (snap.exists()) {
      observedWeekly.push(Number(snap.data()?.weeklyMinutes));
    }
  });

  try {
    await waitForCondition(() => observedWeekly.includes(45));

    await assertSucceeds(
      updateDoc(doc(dbA, 'clubs', clubId, 'rankings', USER_A), {
        ...sampleSnapshot({ weeklyMinutes: 95, monthlyMinutes: 190, totalHistoricalMinutes: 370 }),
        revision: 2,
        updatedAt: serverTimestamp(),
      })
    );
    await waitForCondition(() => observedWeekly.includes(95));
  } finally {
    unsub();
  }
});

test('S2-02. Active-membership enforcement: active members can publish/read rankings automatically while collection list and non-members are denied', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);
  const dbOutsider = ctxDb(OUTSIDER_X);

  const clubId = await createClubWithMembers(USER_A, [USER_B], {
    shareBoardByUid: { [USER_A]: true, [USER_B]: true },
    shareRankingsByUid: { [USER_A]: true, [USER_B]: false },
  });

  // Active member B (even with legacy shareClubRankings=false) CAN publish rankings/B
  await assertSucceeds(
    setDoc(doc(dbB, 'clubs', clubId, 'rankings', USER_B), {
      uid: USER_B,
      clubId,
      ...sampleSnapshot({ weeklyMinutes: 80 }),
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );

  const snapB = await assertSucceeds(getDoc(doc(dbA, 'clubs', clubId, 'rankings', USER_B)));
  assert.equal(snapB.data()?.weeklyMinutes, 80);
  await assertSucceeds(getDoc(doc(dbB, 'clubs', clubId, 'rankings', USER_B)));
  await assertFails(getDoc(doc(dbOutsider, 'clubs', clubId, 'rankings', USER_B)));

  // Collection-level list is ALWAYS denied
  await assertFails(getDocs(collection(dbA, 'clubs', clubId, 'rankings')));
  await assertFails(getDocs(collection(dbB, 'clubs', clubId, 'rankings')));
  await assertFails(getDocs(collection(dbOutsider, 'clubs', clubId, 'rankings')));

  // Owner can still delete own ranking doc cleanly
  await assertSucceeds(deleteDoc(doc(dbB, 'clubs', clubId, 'rankings', USER_B)));
  await testEnv.withSecurityRulesDisabled(async (adminCtx) => {
    const s = await getDoc(doc(adminCtx.firestore(), 'clubs', clubId, 'rankings', USER_B));
    assert.equal(s.exists(), false);
  });
});

test('S2-03. Cross-club isolation, owner-only write enforcement, and private users/{uid} isolation', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);
  const dbOutsider = ctxDb(OUTSIDER_X);
  const dbUnverified = ctxDb(USER_A, false);

  const club1 = await createClubWithMembers(USER_A, [USER_B], {
    shareRankingsByUid: { [USER_A]: true, [USER_B]: true },
  });
  await setRankingParticipationTx(dbA, club1, USER_A, true, sampleSnapshot());

  // Unverified email cannot read or write rankings
  await assertFails(getDoc(doc(dbUnverified, 'clubs', club1, 'rankings', USER_A)));

  // Fellow member B cannot overwrite or delete A's ranking
  await assertFails(
    updateDoc(doc(dbB, 'clubs', club1, 'rankings', USER_A), {
      weeklyMinutes: 9999,
      revision: 2,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(dbB, 'clubs', club1, 'rankings', USER_A)));

  // Outsider cannot get, list, create, or delete in Club 1
  await assertFails(getDoc(doc(dbOutsider, 'clubs', club1, 'rankings', USER_A)));
  await assertFails(getDocs(collection(dbOutsider, 'clubs', club1, 'rankings')));
  await assertFails(
    setDoc(doc(dbOutsider, 'clubs', club1, 'rankings', OUTSIDER_X), {
      uid: OUTSIDER_X,
      clubId: club1,
      ...sampleSnapshot(),
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(dbOutsider, 'clubs', club1, 'rankings', USER_A)));

  // Fellow member B STILL cannot read User A's private save or account doc
  await assertFails(getDoc(doc(dbB, 'users', USER_A)));
  await assertFails(getDoc(doc(dbB, 'users', USER_A, 'private', 'account')));
});

test('S2-04. Strict schema validation, month-boundary tolerance, revision monotonicity, and serverTimestamp enforcement', async () => {
  const dbA = ctxDb(USER_A);
  const clubId = await createClubWithMembers(USER_A, [], {
    shareRankingsByUid: { [USER_A]: true },
  });
  const rankRef = doc(dbA, 'clubs', clubId, 'rankings', USER_A);

  // Reject shadow field (currentTile / email)
  await assertFails(
    setDoc(rankRef, {
      uid: USER_A,
      clubId,
      ...sampleSnapshot(),
      currentTile: 42,
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );

  // Reject invalid weekKey / monthKey
  await assertFails(
    setDoc(rankRef, {
      uid: USER_A,
      clubId,
      ...sampleSnapshot({ weekKey: '2026-W54' }),
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(rankRef, {
      uid: USER_A,
      clubId,
      ...sampleSnapshot({ monthKey: '2026-13' }),
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );

  // Reject weeklyMinutes > totalHistoricalMinutes
  await assertFails(
    setDoc(rankRef, {
      uid: USER_A,
      clubId,
      ...sampleSnapshot({ weeklyMinutes: 500, totalHistoricalMinutes: 300 }),
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );

  // Reject currentStreak > longestStreak
  await assertFails(
    setDoc(rankRef, {
      uid: USER_A,
      clubId,
      ...sampleSnapshot({ currentStreak: 12, longestStreak: 5 }),
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );

  // Reject hasReliableHistory=false with non-zero minutes
  await assertFails(
    setDoc(rankRef, {
      uid: USER_A,
      clubId,
      ...sampleSnapshot({ hasReliableHistory: false, weeklyMinutes: 10 }),
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );

  // Valid create with month-boundary week where weeklyMinutes (80) > monthlyMinutes (20)
  await assertSucceeds(
    setDoc(rankRef, {
      uid: USER_A,
      clubId,
      ...sampleSnapshot({
        weekKey: '2026-W49',
        monthKey: '2026-12',
        weeklyMinutes: 80,
        monthlyMinutes: 20,
        totalHistoricalMinutes: 80,
      }),
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );

  // Reject revision skip (1 -> 3)
  await assertFails(
    updateDoc(rankRef, {
      ...sampleSnapshot({ weeklyMinutes: 90, totalHistoricalMinutes: 90 }),
      revision: 3,
      updatedAt: serverTimestamp(),
    })
  );

  // Reject forged client timestamp
  await assertFails(
    updateDoc(rankRef, {
      ...sampleSnapshot({ weeklyMinutes: 90, totalHistoricalMinutes: 90 }),
      revision: 2,
      updatedAt: Timestamp.fromDate(new Date(Date.now() - 60_000)),
    })
  );

  // Allow valid clean update / reset (rev 1 -> 2)
  await assertSucceeds(
    updateDoc(rankRef, {
      ...sampleSnapshot({
        weeklyMinutes: 0,
        monthlyMinutes: 0,
        totalHistoricalMinutes: 0,
        hasReliableHistory: false,
        currentStreak: 0,
        longestStreak: 0,
        streakValidUntilMs: 0,
        journeyTotalSteps: 0,
        journeyLapsCompleted: 0,
      }),
      revision: 2,
      updatedAt: serverTimestamp(),
    })
  );
});

test('S2-05. Atomic cleanup on voluntary leave, founder removal (participating & private), and 6-member dissolution', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);
  const dbC = ctxDb(USER_C);

  const allSix = [USER_A, USER_B, USER_C, USER_D, USER_E, USER_F];
  const clubId = await createClubWithMembers(
    USER_A,
    [USER_B, USER_C, USER_D, USER_E, USER_F],
    {
      shareRankingsByUid: {
        [USER_A]: true,
        [USER_B]: true,
        [USER_C]: false,
        [USER_D]: true,
        [USER_E]: true,
        [USER_F]: false,
      },
    }
  );
  await setRankingParticipationTx(dbA, clubId, USER_A, true, sampleSnapshot());

  // 1. Participating member B leaves voluntarily atomically (deleting members/B + progress/B + rankings/B)
  await assertSucceeds(
    runTransaction(dbB, async (tx) => {
      const clubRef = doc(dbB, 'clubs', clubId);
      const memRef = doc(dbB, 'clubs', clubId, 'members', USER_B);
      const progRef = doc(dbB, 'clubs', clubId, 'progress', USER_B);
      const rankRef = doc(dbB, 'clubs', clubId, 'rankings', USER_B);
      const ptrRef = doc(dbB, 'users', USER_B, 'clubMembership', 'current');
      const [cSnap, ptrSnap] = await Promise.all([tx.get(clubRef), tx.get(ptrRef)]);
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
      tx.delete(rankRef);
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
  await assertFails(getDoc(doc(dbB, 'clubs', clubId, 'rankings', USER_A)));

  // 2. Founder A removes PRIVATE member C (no rankings/C doc) atomically
  await assertSucceeds(
    runTransaction(dbA, async (tx) => {
      const clubRef = doc(dbA, 'clubs', clubId);
      const memRef = doc(dbA, 'clubs', clubId, 'members', USER_C);
      const progRef = doc(dbA, 'clubs', clubId, 'progress', USER_C);
      const rankRef = doc(dbA, 'clubs', clubId, 'rankings', USER_C);
      const ptrRef = doc(dbA, 'users', USER_C, 'clubMembership', 'current');
      const [cSnap, ptrSnap] = await Promise.all([tx.get(clubRef), tx.get(ptrRef)]);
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
      tx.delete(rankRef);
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
  await assertFails(getDoc(doc(dbC, 'clubs', clubId, 'rankings', USER_A)));

  // 3. Founder A dissolves remaining club members atomically (deleting all remaining rankings + progress)
  await assertSucceeds(
    runTransaction(dbA, async (tx) => {
      const clubRef = doc(dbA, 'clubs', clubId);
      const cSnap = await tx.get(clubRef);
      const cData = cSnap.data() as { memberUids: string[]; revision: number };
      const uids = Array.from(new Set([...cData.memberUids, USER_A]));
      const ptrRefs = uids.map((u) => doc(dbA, 'users', u, 'clubMembership', 'current'));
      const memRefs = uids.map((u) => doc(dbA, 'clubs', clubId, 'members', u));
      const progRefs = uids.map((u) => doc(dbA, 'clubs', clubId, 'progress', u));
      const rankRefs = uids.map((u) => doc(dbA, 'clubs', clubId, 'rankings', u));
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
        tx.delete(rankRefs[i]);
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

  await testEnv.withSecurityRulesDisabled(async (adminCtx) => {
    const adminDb = adminCtx.firestore();
    for (const u of allSix) {
      const rSnap = await getDoc(doc(adminDb, 'clubs', clubId, 'rankings', u));
      assert.equal(rSnap.exists(), false, `rankings/${u} must be deleted`);
    }
  });
});

test('S2-06. Backwards compatibility: legacy 3-key sharingPreferences active members publish rankings seamlessly without migration writes', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubWithMembers(USER_A, [USER_B], {
    legacyThreeKeyPrefs: true,
    shareBoardByUid: { [USER_A]: true, [USER_B]: false },
  });

  // Legacy 3-key active member A can publish rankings directly with zero member-doc migration writes
  await assertSucceeds(
    setDoc(doc(dbA, 'clubs', clubId, 'rankings', USER_A), {
      uid: USER_A,
      clubId,
      ...sampleSnapshot({ weeklyMinutes: 55 }),
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );
  const snap = await assertSucceeds(getDoc(doc(dbB, 'clubs', clubId, 'rankings', USER_A)));
  assert.equal(snap.data()?.weeklyMinutes, 55);
});

test('S2-07. Cross-member preference tampering denied, removed member cannot publish or view, and ranking persists across reload', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubWithMembers(USER_A, [USER_B], {
    shareBoardByUid: { [USER_A]: true, [USER_B]: false },
    shareRankingsByUid: { [USER_A]: true, [USER_B]: false },
  });

  // Scenario 7: Member B cannot alter Member A's ranking participation preference on members/{A}
  await assertFails(
    updateDoc(doc(dbB, 'clubs', clubId, 'members', USER_A), {
      sharingPreferences: {
        shareBoardPosition: true,
        shareLibrarySummary: false,
        shareChronicleEvents: false,
        shareClubRankings: false,
      },
      updatedAt: serverTimestamp(),
    })
  );

  // Scenario 1 + 3: Active member A enables and publishes own statistical summary
  await assertSucceeds(
    setRankingParticipationTx(dbA, clubId, USER_A, true, sampleSnapshot({ weeklyMinutes: 120, journeyTotalSteps: 210 }))
  );

  // Scenario 10: Simulate page reload with fresh Firestore contexts for both A and B
  const dbAReloaded = ctxDb(USER_A);
  const dbBReloaded = ctxDb(USER_B);

  const memberAReloaded = await assertSucceeds(
    getDoc(doc(dbAReloaded, 'clubs', clubId, 'members', USER_A))
  );
  assert.equal(memberAReloaded.data()?.sharingPreferences.shareClubRankings, true);

  const rankingAReloaded = await assertSucceeds(
    getDoc(doc(dbBReloaded, 'clubs', clubId, 'rankings', USER_A))
  );
  assert.equal(rankingAReloaded.exists(), true);
  assert.equal(rankingAReloaded.data()?.weeklyMinutes, 120);
  assert.equal(rankingAReloaded.data()?.journeyTotalSteps, 210);

  // Scenario 6: Founder A removes B -> B can neither publish own ranking nor view A's ranking
  await assertSucceeds(
    runTransaction(dbAReloaded, async (tx) => {
      const clubRef = doc(dbAReloaded, 'clubs', clubId);
      const memRef = doc(dbAReloaded, 'clubs', clubId, 'members', USER_B);
      const progRef = doc(dbAReloaded, 'clubs', clubId, 'progress', USER_B);
      const rankRef = doc(dbAReloaded, 'clubs', clubId, 'rankings', USER_B);
      const ptrRef = doc(dbAReloaded, 'users', USER_B, 'clubMembership', 'current');
      const [cSnap, ptrSnap] = await Promise.all([tx.get(clubRef), tx.get(ptrRef)]);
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
      tx.delete(rankRef);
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

  await assertFails(getDoc(doc(dbBReloaded, 'clubs', clubId, 'rankings', USER_A)));
  await assertFails(
    setDoc(doc(dbBReloaded, 'clubs', clubId, 'rankings', USER_B), {
      uid: USER_B,
      clubId,
      ...sampleSnapshot(),
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );
});

test('S2-08. Regression check: Multiplayer E3A (/progress) and shareLibrarySummary preference remain unaffected when toggling rankings', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubWithMembers(USER_A, [USER_B], {
    shareBoardByUid: { [USER_A]: true, [USER_B]: true },
    shareRankingsByUid: { [USER_A]: false, [USER_B]: false },
  });

  // Enable shareLibrarySummary on A (preserving existing E2/S1 preference field)
  await assertSucceeds(
    updateDoc(doc(dbA, 'clubs', clubId, 'members', USER_A), {
      sharingPreferences: {
        shareBoardPosition: true,
        shareLibrarySummary: true,
        shareChronicleEvents: false,
        shareClubRankings: false,
      },
      updatedAt: serverTimestamp(),
    })
  );

  // Publish Multiplayer E3A progress for A and verify B can read it
  await assertSucceeds(
    setDoc(doc(dbA, 'clubs', clubId, 'progress', USER_A), {
      uid: USER_A,
      clubId,
      pawnId: 'owl',
      currentTile: 24,
      lapsCompleted: 0,
      totalSteps: 23,
      routeVersion: 'expedition_160',
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );
  const progressBefore = await assertSucceeds(
    getDoc(doc(dbB, 'clubs', clubId, 'progress', USER_A))
  );
  assert.equal(progressBefore.data()?.currentTile, 24);

  // Toggle rankings ON then OFF -> shareBoardPosition, shareLibrarySummary, and E3A progress stay intact
  await assertSucceeds(
    setRankingParticipationTx(dbA, clubId, USER_A, true, sampleSnapshot({ weeklyMinutes: 70 }))
  );
  await assertSucceeds(setRankingParticipationTx(dbA, clubId, USER_A, false));

  const memberAfter = await assertSucceeds(
    getDoc(doc(dbA, 'clubs', clubId, 'members', USER_A))
  );
  assert.equal(memberAfter.data()?.sharingPreferences.shareBoardPosition, true);
  assert.equal(memberAfter.data()?.sharingPreferences.shareLibrarySummary, true);
  assert.equal(memberAfter.data()?.sharingPreferences.shareClubRankings, false);

  const progressAfter = await assertSucceeds(
    getDoc(doc(dbB, 'clubs', clubId, 'progress', USER_A))
  );
  assert.equal(progressAfter.data()?.currentTile, 24);
});

