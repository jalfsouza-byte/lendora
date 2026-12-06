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
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import {
  CURRENT_SAVE_VERSION,
  addBook,
  completeOnboarding,
  createDefaultSaveData,
} from '@/src/engine/gameEngine';
import { buildUserCloudPayload } from '@/src/firebase/payloadSanitizer';
import {
  generateClubId,
  generateInviteToken,
} from '@/src/firebase/clubInviteStorage';
import {
  CLUB_MAX_MEMBERS,
  DEFAULT_CLUB_SHARING_PREFERENCES,
} from '@/src/types/club';

/**
 * Official Firebase Firestore Emulator test suite for Etapa E2 (Adventure Clubs & Invites).
 * Covers all 18 mandatory scenarios from Section 13 plus leadership transfer & 6-member dissolution.
 *
 * Run via:
 *   firebase emulators:exec --only firestore --project gen-lang-client-0499181633 \
 *     "npm run test:rules:emulator"
 */

const RULES_FILE = process.env.FIRESTORE_RULES_PATH || 'firestore.rules';
const EMULATOR_HOST =
  process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0] || '127.0.0.1';
const EMULATOR_PORT = Number(
  process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1] || 8089
);

const USER_A = 'u17y90ET7lgZKI9FK4Lkh7tGAIx1'; // Founder
const USER_B = 'u22y90ET7lgZKI9FK4Lkh7tGAIx2'; // Invited friend
const USER_C = 'u33y90ET7lgZKI9FK4Lkh7tGAIx3'; // Outsider / 3rd member
const USER_D = 'u44y90ET7lgZKI9FK4Lkh7tGAIx4';
const USER_E = 'u55y90ET7lgZKI9FK4Lkh7tGAIx5';
const USER_F = 'u66y90ET7lgZKI9FK4Lkh7tGAIx6';
const USER_G = 'u77y90ET7lgZKI9FK4Lkh7tGAIx7'; // 7th candidate

let testEnv: RulesTestEnvironment;

function ctxDb(uid: string): Firestore {
  return testEnv
    .authenticatedContext(uid, {
      email: `${uid}@example.com`,
      email_verified: true,
    })
    .firestore() as unknown as Firestore;
}

async function createClubTx(
  db: Firestore,
  uid: string,
  opts?: { clubId?: string; name?: string; nickname?: string }
): Promise<string> {
  const clubId = opts?.clubId ?? generateClubId();
  const clubRef = doc(db, 'clubs', clubId);
  const memberRef = doc(db, 'clubs', clubId, 'members', uid);
  const membershipRef = doc(db, 'users', uid, 'clubMembership', 'current');

  await runTransaction(db, async (tx) => {
    const membershipSnap = await tx.get(membershipRef);
    tx.set(clubRef, {
      id: clubId,
      name: opts?.name ?? 'Clube das Páginas Antigas',
      description: 'Leitura coletiva aos fins de semana.',
      emblemId: 'owl_crest',
      founderUid: uid,
      status: 'active',
      memberCount: 1,
      memberUids: [uid],
      maxMembers: CLUB_MAX_MEMBERS,
      revision: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    tx.set(memberRef, {
      uid,
      clubId,
      nickname: opts?.nickname ?? 'Fundador A',
      pawnId: 'owl',
      role: 'founder',
      status: 'active',
      sharingPreferences: { ...DEFAULT_CLUB_SHARING_PREFERENCES },
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const payload = {
      uid,
      status: 'active',
      activeClubId: clubId,
      role: 'founder',
      pendingClubId: null,
      pendingClubName: null,
      pendingInviteToken: null,
      updatedAt: serverTimestamp(),
    };
    if (membershipSnap.exists()) {
      tx.update(membershipRef, payload);
    } else {
      tx.set(membershipRef, payload);
    }
  });

  return clubId;
}

async function createInviteDoc(
  db: Firestore,
  founderUid: string,
  clubId: string,
  opts?: { ttlMs?: number; token?: string; clubName?: string }
): Promise<string> {
  const token = opts?.token ?? generateInviteToken();
  const expiresAt = Timestamp.fromDate(
    new Date(Date.now() + (opts?.ttlMs ?? 7 * 24 * 60 * 60 * 1000))
  );
  await setDoc(doc(db, 'clubInvites', token), {
    token,
    clubId,
    clubName: opts?.clubName ?? 'Clube das Páginas Antigas',
    clubEmblemId: 'owl_crest',
    createdByUid: founderUid,
    founderNickname: 'Fundador A',
    status: 'active',
    expiresAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return token;
}

async function submitJoinRequestTx(
  db: Firestore,
  uid: string,
  clubId: string,
  inviteToken: string,
  nickname = 'Leitor Convidado'
): Promise<void> {
  const reqRef = doc(db, 'clubs', clubId, 'joinRequests', uid);
  const membershipRef = doc(db, 'users', uid, 'clubMembership', 'current');
  await runTransaction(db, async (tx) => {
    const [mSnap, rSnap] = await Promise.all([
      tx.get(membershipRef),
      tx.get(reqRef),
    ]);
    if (rSnap.exists()) {
      tx.update(reqRef, {
        inviteToken,
        nickname,
        pawnId: 'fox',
        status: 'pending',
        decidedAt: null,
        decidedByUid: null,
        updatedAt: serverTimestamp(),
      });
    } else {
      tx.set(reqRef, {
        uid,
        clubId,
        inviteToken,
        nickname,
        pawnId: 'fox',
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        decidedAt: null,
        decidedByUid: null,
      });
    }
    const pendingPayload = {
      uid,
      status: 'pending',
      activeClubId: null,
      role: null,
      pendingClubId: clubId,
      pendingClubName: 'Clube das Páginas Antigas',
      pendingInviteToken: inviteToken,
      updatedAt: serverTimestamp(),
    };
    if (mSnap.exists()) {
      tx.update(membershipRef, pendingPayload);
    } else {
      tx.set(membershipRef, pendingPayload);
    }
  });
}

async function approveJoinRequestTx(
  db: Firestore,
  founderUid: string,
  clubId: string,
  requesterUid: string
): Promise<void> {
  const clubRef = doc(db, 'clubs', clubId);
  const reqRef = doc(db, 'clubs', clubId, 'joinRequests', requesterUid);
  const memberRef = doc(db, 'clubs', clubId, 'members', requesterUid);
  const reqMembershipRef = doc(
    db,
    'users',
    requesterUid,
    'clubMembership',
    'current'
  );

  await runTransaction(db, async (tx) => {
    const [clubSnap, reqSnap, existingMemberSnap, reqMembershipSnap] =
      await Promise.all([
        tx.get(clubRef),
        tx.get(reqRef),
        tx.get(memberRef),
        tx.get(reqMembershipRef),
      ]);
    const clubData = clubSnap.data() as {
      memberCount: number;
      memberUids: string[];
      maxMembers: number;
      revision: number;
    };
    const reqData = reqSnap.data() as { nickname: string; pawnId: string };
    if (existingMemberSnap.exists()) {
      throw new Error('already-member');
    }
    if (
      clubData.memberCount >= clubData.maxMembers ||
      clubData.memberUids.length >= CLUB_MAX_MEMBERS
    ) {
      throw new Error('club-full');
    }

    const nextUids = [...clubData.memberUids, requesterUid];
    tx.update(clubRef, {
      memberCount: nextUids.length,
      memberUids: nextUids,
      revision: clubData.revision + 1,
      updatedAt: serverTimestamp(),
    });
    tx.set(memberRef, {
      uid: requesterUid,
      clubId,
      nickname: reqData.nickname,
      pawnId: reqData.pawnId,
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
    if (reqMembershipSnap.exists()) {
      tx.update(reqMembershipRef, {
        status: 'active',
        activeClubId: clubId,
        role: 'member',
        pendingClubId: null,
        pendingClubName: null,
        pendingInviteToken: null,
        updatedAt: serverTimestamp(),
      });
    } else {
      tx.set(reqMembershipRef, {
        uid: requesterUid,
        status: 'active',
        activeClubId: clubId,
        role: 'member',
        pendingClubId: null,
        pendingClubName: null,
        pendingInviteToken: null,
        updatedAt: serverTimestamp(),
      });
    }
  });
}

async function removeMemberTx(
  db: Firestore,
  clubId: string,
  targetUid: string
): Promise<void> {
  const clubRef = doc(db, 'clubs', clubId);
  const memberRef = doc(db, 'clubs', clubId, 'members', targetUid);
  const membershipRef = doc(
    db,
    'users',
    targetUid,
    'clubMembership',
    'current'
  );
  await runTransaction(db, async (tx) => {
    const [clubSnap, membershipSnap] = await Promise.all([
      tx.get(clubRef),
      tx.get(membershipRef),
    ]);
    const clubData = clubSnap.data() as {
      memberUids: string[];
      revision: number;
    };
    const nextUids = clubData.memberUids.filter((u) => u !== targetUid);
    tx.update(clubRef, {
      memberCount: nextUids.length,
      memberUids: nextUids,
      revision: clubData.revision + 1,
      updatedAt: serverTimestamp(),
    });
    tx.delete(memberRef);
    if (membershipSnap.exists()) {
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
  });
}

async function leaveClubTx(
  db: Firestore,
  clubId: string,
  uid: string
): Promise<void> {
  const clubRef = doc(db, 'clubs', clubId);
  const memberRef = doc(db, 'clubs', clubId, 'members', uid);
  const membershipRef = doc(db, 'users', uid, 'clubMembership', 'current');
  await runTransaction(db, async (tx) => {
    const [clubSnap, membershipSnap] = await Promise.all([
      tx.get(clubRef),
      tx.get(membershipRef),
    ]);
    const clubData = clubSnap.data() as {
      memberUids: string[];
      revision: number;
    };
    const nextUids = clubData.memberUids.filter((u) => u !== uid);
    tx.update(clubRef, {
      memberCount: nextUids.length,
      memberUids: nextUids,
      revision: clubData.revision + 1,
      updatedAt: serverTimestamp(),
    });
    tx.delete(memberRef);
    if (membershipSnap.exists()) {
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

test('E2-01. User A creates a private Adventure Club atomically', async () => {
  const dbA = ctxDb(USER_A);
  const clubId = await assertSucceeds(createClubTx(dbA, USER_A));

  const clubSnap = await assertSucceeds(getDoc(doc(dbA, 'clubs', clubId)));
  assert.equal(clubSnap.exists(), true);
  assert.equal(clubSnap.data()?.memberCount, 1);
  assert.deepEqual(clubSnap.data()?.memberUids, [USER_A]);
  assert.equal(clubSnap.data()?.maxMembers, 6);

  const memberSnap = await assertSucceeds(
    getDoc(doc(dbA, 'clubs', clubId, 'members', USER_A))
  );
  assert.equal(memberSnap.data()?.role, 'founder');

  const membershipSnap = await assertSucceeds(
    getDoc(doc(dbA, 'users', USER_A, 'clubMembership', 'current'))
  );
  assert.equal(membershipSnap.data()?.activeClubId, clubId);
  assert.equal(membershipSnap.data()?.role, 'founder');
});

test('E2-02. User B receives invite link and previews invite without gaining club read access', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubTx(dbA, USER_A);
  const token = await assertSucceeds(createInviteDoc(dbA, USER_A, clubId));

  // User B can preview the invite token by exact ID
  const inviteSnap = await assertSucceeds(
    getDoc(doc(dbB, 'clubInvites', token))
  );
  assert.equal(inviteSnap.exists(), true);
  assert.equal(inviteSnap.data()?.clubId, clubId);
  assert.equal(inviteSnap.data()?.status, 'active');

  // Having the invite NEVER grants access to private club or members
  await assertFails(getDoc(doc(dbB, 'clubs', clubId)));
  await assertFails(getDocs(collection(dbB, 'clubs', clubId, 'members')));
});

test('E2-03. User B requests entry using valid active unexpired invite', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubTx(dbA, USER_A);
  const token = await createInviteDoc(dbA, USER_A, clubId);

  await assertSucceeds(
    submitJoinRequestTx(dbB, USER_B, clubId, token, 'Helena')
  );

  // User B can read their own join request
  const ownReq = await assertSucceeds(
    getDoc(doc(dbB, 'clubs', clubId, 'joinRequests', USER_B))
  );
  assert.equal(ownReq.data()?.status, 'pending');

  // Founder A can list pending join requests
  const founderList = await assertSucceeds(
    getDocs(collection(dbA, 'clubs', clubId, 'joinRequests'))
  );
  assert.equal(founderList.size, 1);
});

test('E2-04 & E2-05. User A approves User B atomically and User B immediately accesses club and roster', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubTx(dbA, USER_A);
  const token = await createInviteDoc(dbA, USER_A, clubId);
  await submitJoinRequestTx(dbB, USER_B, clubId, token, 'Helena');

  await assertSucceeds(approveJoinRequestTx(dbA, USER_A, clubId, USER_B));

  // User B now reads club metadata and members roster
  const clubSnap = await assertSucceeds(getDoc(doc(dbB, 'clubs', clubId)));
  assert.equal(clubSnap.data()?.memberCount, 2);
  assert.deepEqual(clubSnap.data()?.memberUids, [USER_A, USER_B]);

  const membersSnap = await assertSucceeds(
    getDocs(collection(dbB, 'clubs', clubId, 'members'))
  );
  assert.equal(membersSnap.size, 2);

  // User B's clubMembership pointer is now active
  const mSnap = await assertSucceeds(
    getDoc(doc(dbB, 'users', USER_B, 'clubMembership', 'current'))
  );
  assert.equal(mSnap.data()?.status, 'active');
  assert.equal(mSnap.data()?.activeClubId, clubId);
});

test('E2-06. User C without invite or membership cannot read club, members, joinRequests, or list clubs/invites', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);
  const dbC = ctxDb(USER_C);

  const clubId = await createClubTx(dbA, USER_A);
  const token = await createInviteDoc(dbA, USER_A, clubId);
  await submitJoinRequestTx(dbB, USER_B, clubId, token, 'Helena');

  await assertFails(getDoc(doc(dbC, 'clubs', clubId)));
  await assertFails(getDocs(collection(dbC, 'clubs')));
  await assertFails(getDoc(doc(dbC, 'clubs', clubId, 'members', USER_A)));
  await assertFails(getDocs(collection(dbC, 'clubs', clubId, 'members')));
  await assertFails(getDoc(doc(dbC, 'clubs', clubId, 'joinRequests', USER_B)));
  await assertFails(getDocs(collection(dbC, 'clubs', clubId, 'joinRequests')));
  await assertFails(getDocs(collection(dbC, 'clubInvites')));
  // Even filtered query for User A's invites by User C is denied
  await assertFails(
    getDocs(
      query(
        collection(dbC, 'clubInvites'),
        where('createdByUid', '==', USER_A)
      )
    )
  );
});

test('E2-07. User B cannot promote self to founder or edit club settings', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubTx(dbA, USER_A);
  const token = await createInviteDoc(dbA, USER_A, clubId);
  await submitJoinRequestTx(dbB, USER_B, clubId, token, 'Helena');
  await approveJoinRequestTx(dbA, USER_A, clubId, USER_B);

  // Attempt to promote own member doc role to founder
  await assertFails(
    updateDoc(doc(dbB, 'clubs', clubId, 'members', USER_B), {
      role: 'founder',
      updatedAt: serverTimestamp(),
    })
  );

  // Attempt to overwrite club founderUid or name
  await assertFails(
    updateDoc(doc(dbB, 'clubs', clubId), {
      founderUid: USER_B,
      revision: 3,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(dbB, 'clubs', clubId), {
      name: 'Clube Hackeado',
      revision: 3,
      updatedAt: serverTimestamp(),
    })
  );

  // Legitimate own profile update (nickname + pawnId) succeeds
  await assertSucceeds(
    updateDoc(doc(dbB, 'clubs', clubId, 'members', USER_B), {
      nickname: 'Helena Leituras',
      pawnId: 'cat',
      updatedAt: serverTimestamp(),
    })
  );
});

test('E2-08. User B cannot self-approve own join request or directly insert member doc', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubTx(dbA, USER_A);
  const token = await createInviteDoc(dbA, USER_A, clubId);
  await submitJoinRequestTx(dbB, USER_B, clubId, token, 'Helena');

  // Attempt to self-approve joinRequest
  await assertFails(
    updateDoc(doc(dbB, 'clubs', clubId, 'joinRequests', USER_B), {
      status: 'approved',
      decidedAt: serverTimestamp(),
      decidedByUid: USER_B,
      updatedAt: serverTimestamp(),
    })
  );

  // Attempt to directly create member doc
  await assertFails(
    setDoc(doc(dbB, 'clubs', clubId, 'members', USER_B), {
      uid: USER_B,
      clubId,
      nickname: 'Helena',
      pawnId: 'fox',
      role: 'member',
      status: 'active',
      sharingPreferences: { ...DEFAULT_CLUB_SHARING_PREFERENCES },
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Attempt to self-promote membership pointer to active
  await assertFails(
    updateDoc(doc(dbB, 'users', USER_B, 'clubMembership', 'current'), {
      status: 'active',
      activeClubId: clubId,
      role: 'member',
      pendingClubId: null,
      pendingClubName: null,
      pendingInviteToken: null,
      updatedAt: serverTimestamp(),
    })
  );
});

test('E2-09. Expired invite is rejected server-side on join request', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubTx(dbA, USER_A);
  const expiredToken = generateInviteToken();

  // Seed an already-expired invite bypassing rules to simulate time passing after creation
  await testEnv.withSecurityRulesDisabled(async (adminCtx) => {
    const adminDb = adminCtx.firestore();
    await setDoc(doc(adminDb, 'clubInvites', expiredToken), {
      token: expiredToken,
      clubId,
      clubName: 'Clube das Páginas Antigas',
      clubEmblemId: 'owl_crest',
      createdByUid: USER_A,
      founderNickname: 'Fundador A',
      status: 'active',
      expiresAt: Timestamp.fromDate(new Date(Date.now() - 60_000)),
      createdAt: Timestamp.fromDate(new Date(Date.now() - 86_400_000)),
      updatedAt: Timestamp.fromDate(new Date(Date.now() - 86_400_000)),
    });
  });

  await assertFails(
    submitJoinRequestTx(dbB, USER_B, clubId, expiredToken, 'Helena')
  );
});

test('E2-10. Revoked invite is rejected server-side on join request', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubTx(dbA, USER_A);
  const token = await createInviteDoc(dbA, USER_A, clubId);

  await assertSucceeds(
    updateDoc(doc(dbA, 'clubInvites', token), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    })
  );

  await assertFails(submitJoinRequestTx(dbB, USER_B, clubId, token, 'Helena'));
});

test('E2-11 & E2-12. Concurrent approvals racing for the 6th slot never exceed 6 members, and 7th participant cannot enter', async () => {
  const dbA = ctxDb(USER_A);
  const clubId = await createClubTx(dbA, USER_A);
  const token = await createInviteDoc(dbA, USER_A, clubId);

  // Fill slots 2, 3, 4, 5 (total 5 members)
  for (const [uid, name] of [
    [USER_B, 'Leitor B'],
    [USER_C, 'Leitor C'],
    [USER_D, 'Leitor D'],
    [USER_E, 'Leitor E'],
  ] as const) {
    await submitJoinRequestTx(ctxDb(uid), uid, clubId, token, name);
    await approveJoinRequestTx(dbA, USER_A, clubId, uid);
  }

  // Both USER_F and USER_G submit valid pending requests while club has 5/6 members
  await submitJoinRequestTx(ctxDb(USER_F), USER_F, clubId, token, 'Leitor F');
  await submitJoinRequestTx(ctxDb(USER_G), USER_G, clubId, token, 'Leitor G');

  // Race two simultaneous approvals for the final (6th) seat!
  const results = await Promise.allSettled([
    approveJoinRequestTx(dbA, USER_A, clubId, USER_F),
    approveJoinRequestTx(dbA, USER_A, clubId, USER_G),
  ]);

  const succeeded = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');
  assert.equal(succeeded.length, 1, 'exactly one concurrent approval must succeed');
  assert.equal(rejected.length, 1, 'the competing 7th approval must fail');

  const clubSnap = await getDoc(doc(dbA, 'clubs', clubId));
  assert.equal(clubSnap.data()?.memberCount, 6);
  assert.equal((clubSnap.data()?.memberUids as string[]).length, 6);

  const membersSnap = await getDocs(collection(dbA, 'clubs', clubId, 'members'));
  assert.equal(membersSnap.size, 6);

  // Identify the rejected 7th candidate and confirm even direct rules attack cannot insert a 7th member
  const seventhUid = (clubSnap.data()?.memberUids as string[]).includes(USER_F)
    ? USER_G
    : USER_F;

  await assertFails(
    runTransaction(dbA, async (tx) => {
      const cSnap = await tx.get(doc(dbA, 'clubs', clubId));
      const cData = cSnap.data() as { memberUids: string[]; revision: number };
      tx.update(doc(dbA, 'clubs', clubId), {
        memberCount: 7,
        memberUids: [...cData.memberUids, seventhUid],
        revision: cData.revision + 1,
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(dbA, 'clubs', clubId, 'members', seventhUid), {
        uid: seventhUid,
        clubId,
        nickname: 'Intruso 7',
        pawnId: 'frog',
        role: 'member',
        status: 'active',
        sharingPreferences: { ...DEFAULT_CLUB_SHARING_PREFERENCES },
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    })
  );

  // Also test full 6-member club dissolution atomically inside Firestore rules/transaction limits
  await assertSucceeds(
    runTransaction(dbA, async (tx) => {
      const clubRef = doc(dbA, 'clubs', clubId);
      const cSnap = await tx.get(clubRef);
      const cData = cSnap.data() as { memberUids: string[]; revision: number };
      const uids = Array.from(new Set([...cData.memberUids, USER_A]));
      const mRefs = uids.map((u) =>
        doc(dbA, 'users', u, 'clubMembership', 'current')
      );
      const memRefs = uids.map((u) => doc(dbA, 'clubs', clubId, 'members', u));
      const [mSnaps, memSnaps] = await Promise.all([
        Promise.all(mRefs.map((r) => tx.get(r))),
        Promise.all(memRefs.map((r) => tx.get(r))),
      ]);
      tx.update(clubRef, {
        status: 'closed',
        memberCount: 0,
        memberUids: [],
        revision: cData.revision + 1,
        updatedAt: serverTimestamp(),
      });
      for (let i = 0; i < memRefs.length; i += 1) {
        if (memSnaps[i].exists()) tx.delete(memRefs[i]);
      }
      for (let i = 0; i < mRefs.length; i += 1) {
        if (mSnaps[i].exists()) {
          tx.update(mRefs[i], {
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
});

test('E2-13 & E2-15. Founder removes participant atomically and removed user immediately loses all club access', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubTx(dbA, USER_A);
  const token = await createInviteDoc(dbA, USER_A, clubId);
  await submitJoinRequestTx(dbB, USER_B, clubId, token, 'Helena');
  await approveJoinRequestTx(dbA, USER_A, clubId, USER_B);

  // Confirm B currently has access
  await assertSucceeds(getDoc(doc(dbB, 'clubs', clubId)));
  await assertSucceeds(getDocs(collection(dbB, 'clubs', clubId, 'members')));

  // Founder removes B
  await assertSucceeds(removeMemberTx(dbA, clubId, USER_B));

  // Immediately denied on club metadata and members roster
  await assertFails(getDoc(doc(dbB, 'clubs', clubId)));
  await assertFails(getDocs(collection(dbB, 'clubs', clubId, 'members')));
  await assertFails(getDoc(doc(dbB, 'clubs', clubId, 'members', USER_A)));

  // B's clubMembership is reset to none so they can join/create another club
  const bMembership = await assertSucceeds(
    getDoc(doc(dbB, 'users', USER_B, 'clubMembership', 'current'))
  );
  assert.equal(bMembership.data()?.status, 'none');
  assert.equal(bMembership.data()?.activeClubId, null);
});

test('E2-14. Member leaves voluntarily atomically, and founder leadership transfer works atomically', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);
  const dbC = ctxDb(USER_C);

  const clubId = await createClubTx(dbA, USER_A);
  const token = await createInviteDoc(dbA, USER_A, clubId);
  await submitJoinRequestTx(dbB, USER_B, clubId, token, 'Helena');
  await approveJoinRequestTx(dbA, USER_A, clubId, USER_B);
  await submitJoinRequestTx(dbC, USER_C, clubId, token, 'Mateus');
  await approveJoinRequestTx(dbA, USER_A, clubId, USER_C);

  // Member C leaves voluntarily
  await assertSucceeds(leaveClubTx(dbC, clubId, USER_C));
  await assertFails(getDoc(doc(dbC, 'clubs', clubId)));

  const afterLeave = await getDoc(doc(dbA, 'clubs', clubId));
  assert.equal(afterLeave.data()?.memberCount, 2);

  // Founder A cannot simply delete self while still founder
  await assertFails(deleteDoc(doc(dbA, 'clubs', clubId, 'members', USER_A)));

  // Founder A transfers leadership to B atomically
  await assertSucceeds(
    runTransaction(dbA, async (tx) => {
      const clubRef = doc(dbA, 'clubs', clubId);
      const oldMemRef = doc(dbA, 'clubs', clubId, 'members', USER_A);
      const newMemRef = doc(dbA, 'clubs', clubId, 'members', USER_B);
      const oldPtrRef = doc(dbA, 'users', USER_A, 'clubMembership', 'current');
      const newPtrRef = doc(dbA, 'users', USER_B, 'clubMembership', 'current');
      const cSnap = await tx.get(clubRef);
      const rev = (cSnap.data() as { revision: number }).revision;
      tx.update(clubRef, {
        founderUid: USER_B,
        revision: rev + 1,
        updatedAt: serverTimestamp(),
      });
      tx.update(oldMemRef, { role: 'member', updatedAt: serverTimestamp() });
      tx.update(newMemRef, { role: 'founder', updatedAt: serverTimestamp() });
      tx.update(oldPtrRef, { role: 'member', updatedAt: serverTimestamp() });
      tx.update(newPtrRef, { role: 'founder', updatedAt: serverTimestamp() });
    })
  );

  // Now former founder A can leave voluntarily, and new founder B retains admin control
  await assertSucceeds(leaveClubTx(dbA, clubId, USER_A));
  const clubAsB = await assertSucceeds(getDoc(doc(dbB, 'clubs', clubId)));
  assert.equal(clubAsB.data()?.founderUid, USER_B);
  assert.equal(clubAsB.data()?.memberCount, 1);
});

test('E2-16 & E2-17. Personal E1 v5 save remains intact and completely isolated from all club operations', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  // Create real E1 v5 private saves for User A and User B
  let saveA = createDefaultSaveData(USER_A);
  saveA = completeOnboarding(saveA, {
    name: 'Alice Privada',
    readerTitle: 'Guardiã de Tomos',
    pawnId: 'owl',
  });
  saveA = addBook(saveA, {
    title: 'O Nome do Vento',
    author: 'Patrick Rothfuss',
    genre: 'Fantasia',
    totalPages: 656,
    status: 'reading',
    personalReward: 'Café especial',
  });
  const payloadA = buildUserCloudPayload({
    user: { uid: USER_A, displayName: 'Alice Privada', photoURL: null },
    saveData: saveA,
    migratedFromLocal: true,
    revision: 1,
  });

  await assertSucceeds(
    setDoc(doc(dbA, 'users', USER_A), {
      ...payloadA,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Run a full club lifecycle (create -> invite -> join -> approve -> remove)
  const clubId = await createClubTx(dbA, USER_A);
  const token = await createInviteDoc(dbA, USER_A, clubId);
  await submitJoinRequestTx(dbB, USER_B, clubId, token, 'Bob');
  await approveJoinRequestTx(dbA, USER_A, clubId, USER_B);

  // Fellow club member B STILL cannot read User A's private users/{uid} document
  await assertFails(getDoc(doc(dbB, 'users', USER_A)));
  await assertFails(getDoc(doc(dbB, 'users', USER_A, 'private', 'account')));

  // Remove B and verify User A's private v5 save was never touched
  await removeMemberTx(dbA, clubId, USER_B);

  const afterSaveA = await assertSucceeds(getDoc(doc(dbA, 'users', USER_A)));
  assert.equal(afterSaveA.data()?.revision, 1);
  assert.equal(afterSaveA.data()?.saveVersion, CURRENT_SAVE_VERSION);
  assert.equal(
    (afterSaveA.data()?.saveData as { books: Array<{ title: string }> })
      .books[0]?.title,
    'O Nome do Vento'
  );
});

test('E2-18. Concurrent real-time listeners (simulated two sessions/tabs) receive live club roster & membership updates', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);

  const clubId = await createClubTx(dbA, USER_A);
  const token = await createInviteDoc(dbA, USER_A, clubId);
  await submitJoinRequestTx(dbB, USER_B, clubId, token, 'Helena');

  // Attach live listeners as Session A (club members) and Session B (own membership pointer)
  const observedMemberCountsA: number[] = [];
  const observedStatusesB: string[] = [];

  const waitForCondition = (
    predicate: () => boolean,
    timeoutMs = 5000
  ): Promise<void> =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        if (predicate()) {
          clearInterval(timer);
          resolve();
        } else if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(new Error('Timed out waiting for realtime snapshot update'));
        }
      }, 25);
    });

  const unsubA = onSnapshot(
    collection(dbA, 'clubs', clubId, 'members'),
    (snap) => {
      observedMemberCountsA.push(snap.size);
    }
  );
  const unsubB = onSnapshot(
    doc(dbB, 'users', USER_B, 'clubMembership', 'current'),
    (snap) => {
      observedStatusesB.push(String(snap.data()?.status ?? 'none'));
    }
  );

  try {
    await waitForCondition(
      () =>
        observedMemberCountsA.includes(1) &&
        observedStatusesB.includes('pending')
    );

    // Founder A approves B -> both sessions receive live updates
    await approveJoinRequestTx(dbA, USER_A, clubId, USER_B);
    await waitForCondition(
      () =>
        observedMemberCountsA.includes(2) &&
        observedStatusesB.includes('active')
    );

    // Member B leaves voluntarily -> both sessions reflect removal live
    await leaveClubTx(dbB, clubId, USER_B);
    await waitForCondition(
      () =>
        observedMemberCountsA[observedMemberCountsA.length - 1] === 1 &&
        observedStatusesB[observedStatusesB.length - 1] === 'none'
    );
  } finally {
    unsubA();
    unsubB();
  }
});
