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
  doc,
  getDoc,
  getDocs,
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
  MULTI_CLUB_CREATOR_MAX_CLUBS,
  MULTI_CLUB_CREATOR_UID,
  type ClubVisibility,
} from '@/src/types/club';

/**
 * Official Firebase Firestore Emulator test suite for:
 * 1. Multi-club creator restriction (authorized UID u17y90ET7lgZKI9FK4Lkh7tGAIx1 up to 10 clubs;
 *    all other users strictly limited to 1 active club).
 * 2. Club visibility ('public' open discovery & direct join vs 'invite_only' hidden & invite-only).
 * 3. Preservation of users/{uid}.saveData privacy.
 */

const RULES_FILE = process.env.FIRESTORE_RULES_PATH || 'firestore.rules';
const EMULATOR_HOST =
  process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0] || '127.0.0.1';
const EMULATOR_PORT = Number(
  process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1] || 8089
);

const CREATOR_UID = MULTI_CLUB_CREATOR_UID; // u17y90ET7lgZKI9FK4Lkh7tGAIx1
const REGULAR_A = 'u22y90ET7lgZKI9FK4Lkh7tGAIx2';
const REGULAR_B = 'u33y90ET7lgZKI9FK4Lkh7tGAIx3';

let testEnv: RulesTestEnvironment;

function ctxDb(uid: string): Firestore {
  return testEnv
    .authenticatedContext(uid, {
      email: `${uid}@example.com`,
      email_verified: true,
    })
    .firestore() as unknown as Firestore;
}

async function createClubWithVisibilityTx(
  db: Firestore,
  uid: string,
  opts?: {
    clubId?: string;
    name?: string;
    visibility?: ClubVisibility;
    nickname?: string;
  }
): Promise<string> {
  const clubId = opts?.clubId ?? generateClubId();
  const visibility: ClubVisibility = opts?.visibility ?? 'public';
  const clubRef = doc(db, 'clubs', clubId);
  const memberRef = doc(db, 'clubs', clubId, 'members', uid);
  const membershipRef = doc(db, 'users', uid, 'clubMembership', 'current');

  await runTransaction(db, async (tx) => {
    const mSnap = await tx.get(membershipRef);
    const existingData = mSnap.exists()
      ? (mSnap.data() as {
          activeClubId?: string | null;
          activeClubIds?: string[];
        })
      : undefined;
    const prevIds = Array.isArray(existingData?.activeClubIds)
      ? existingData.activeClubIds
      : existingData?.activeClubId
        ? [existingData.activeClubId]
        : [];
    const nextIds = [...prevIds, clubId];

    tx.set(clubRef, {
      id: clubId,
      name: opts?.name ?? 'Clube de Aventura',
      description: 'Leitura coletiva no Lendora.',
      emblemId: 'owl_crest',
      founderUid: uid,
      status: 'active',
      visibility,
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
      nickname: opts?.nickname ?? 'Fundador',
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
      activeClubIds: nextIds,
      role: 'founder',
      pendingClubId: null,
      pendingClubName: null,
      pendingInviteToken: null,
      updatedAt: serverTimestamp(),
    };
    if (mSnap.exists()) {
      tx.update(membershipRef, payload);
    } else {
      tx.set(membershipRef, payload);
    }
  });

  return clubId;
}

async function directJoinClubTx(
  db: Firestore,
  uid: string,
  clubId: string,
  nickname = 'Leitor Novo'
): Promise<void> {
  const clubRef = doc(db, 'clubs', clubId);
  const memberRef = doc(db, 'clubs', clubId, 'members', uid);
  const membershipRef = doc(db, 'users', uid, 'clubMembership', 'current');

  await runTransaction(db, async (tx) => {
    const [clubSnap, mSnap] = await Promise.all([
      tx.get(clubRef),
      tx.get(membershipRef),
    ]);
    const clubData = clubSnap.data() as {
      memberUids: string[];
      revision: number;
    };
    const existingData = mSnap.exists()
      ? (mSnap.data() as {
          activeClubId?: string | null;
          activeClubIds?: string[];
        })
      : undefined;
    const prevIds = Array.isArray(existingData?.activeClubIds)
      ? existingData.activeClubIds
      : existingData?.activeClubId
        ? [existingData.activeClubId]
        : [];
    const nextIds = [...prevIds, clubId];
    const nextMemberUids = [...clubData.memberUids, uid];

    tx.update(clubRef, {
      memberCount: nextMemberUids.length,
      memberUids: nextMemberUids,
      revision: clubData.revision + 1,
      updatedAt: serverTimestamp(),
    });
    tx.set(memberRef, {
      uid,
      clubId,
      nickname,
      pawnId: 'fox',
      role: 'member',
      status: 'active',
      sharingPreferences: { ...DEFAULT_CLUB_SHARING_PREFERENCES },
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const payload = {
      uid,
      status: 'active',
      activeClubId: clubId,
      activeClubIds: nextIds,
      role: 'member',
      pendingClubId: null,
      pendingClubName: null,
      pendingInviteToken: null,
      updatedAt: serverTimestamp(),
    };
    if (mSnap.exists()) {
      tx.update(membershipRef, payload);
    } else {
      tx.set(membershipRef, payload);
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

test('MV-01. Authorized creator can create multiple clubs (public & invite_only), switch active club, and is capped at 10', async () => {
  const dbCreator = ctxDb(CREATOR_UID);

  const createdClubIds: string[] = [];
  for (let i = 1; i <= MULTI_CLUB_CREATOR_MAX_CLUBS; i += 1) {
    const cid = await assertSucceeds(
      createClubWithVisibilityTx(dbCreator, CREATOR_UID, {
        name: `Clube ${i}`,
        visibility: i % 2 === 0 ? 'invite_only' : 'public',
      })
    );
    createdClubIds.push(cid);
  }

  // 11th club must be rejected by Firestore rules
  await assertFails(
    createClubWithVisibilityTx(dbCreator, CREATOR_UID, {
      name: 'Clube 11 Excedente',
      visibility: 'public',
    })
  );

  // Creator can list all own clubs via array-contains memberUids
  const myClubsSnap = await assertSucceeds(
    getDocs(
      query(
        collection(dbCreator, 'clubs'),
        where('memberUids', 'array-contains', CREATOR_UID)
      )
    )
  );
  assert.equal(myClubsSnap.size, MULTI_CLUB_CREATOR_MAX_CLUBS);

  // Creator can switch selected activeClubId to club #1
  await assertSucceeds(
    updateDoc(doc(dbCreator, 'users', CREATOR_UID, 'clubMembership', 'current'), {
      activeClubId: createdClubIds[0],
      role: 'founder',
      updatedAt: serverTimestamp(),
    })
  );
  const membershipSnap = await getDoc(
    doc(dbCreator, 'users', CREATOR_UID, 'clubMembership', 'current')
  );
  assert.equal(membershipSnap.data()?.activeClubId, createdClubIds[0]);
  assert.equal(
    (membershipSnap.data()?.activeClubIds as string[]).length,
    MULTI_CLUB_CREATOR_MAX_CLUBS
  );
});

test('MV-02. Regular user is strictly limited to 1 active club (cannot create 2nd club or direct-join another public club)', async () => {
  const dbCreator = ctxDb(CREATOR_UID);
  const dbRegA = ctxDb(REGULAR_A);

  // Creator creates a public club
  const publicClubId = await assertSucceeds(
    createClubWithVisibilityTx(dbCreator, CREATOR_UID, {
      name: 'Clube Aberto da Floresta',
      visibility: 'public',
    })
  );

  // Regular user A creates their 1st club -> allowed
  const firstClubId = await assertSucceeds(
    createClubWithVisibilityTx(dbRegA, REGULAR_A, {
      name: 'Clube Único de A',
      visibility: 'public',
    })
  );
  assert.ok(firstClubId);

  // Regular user A tries to create a 2nd club -> DENIED by rules
  await assertFails(
    createClubWithVisibilityTx(dbRegA, REGULAR_A, {
      name: 'Segundo Clube Proibido',
      visibility: 'public',
    })
  );

  // Regular user A tries to direct-join creator's public club while already in a club -> DENIED
  await assertFails(directJoinClubTx(dbRegA, REGULAR_A, publicClubId, 'Leitor A'));
});

test('MV-03. Public clubs appear in open search and allow direct join; invite_only clubs stay hidden and block direct join', async () => {
  const dbCreator = ctxDb(CREATOR_UID);
  const dbRegA = ctxDb(REGULAR_A);
  const dbRegB = ctxDb(REGULAR_B);

  const publicClubId = await assertSucceeds(
    createClubWithVisibilityTx(dbCreator, CREATOR_UID, {
      name: 'Expedição Aberta',
      visibility: 'public',
    })
  );
  const privateClubId = await assertSucceeds(
    createClubWithVisibilityTx(dbCreator, CREATOR_UID, {
      name: 'Sociedade Secreta',
      visibility: 'invite_only',
    })
  );

  // Open search query (visibility == 'public') succeeds and returns ONLY the public club
  const publicQuerySnap = await assertSucceeds(
    getDocs(
      query(collection(dbRegA, 'clubs'), where('visibility', '==', 'public'))
    )
  );
  assert.equal(publicQuerySnap.size, 1);
  assert.equal(publicQuerySnap.docs[0].id, publicClubId);

  // Unfiltered collection list and invite_only query are DENIED for non-members
  await assertFails(getDocs(collection(dbRegA, 'clubs')));
  await assertFails(
    getDocs(
      query(
        collection(dbRegA, 'clubs'),
        where('visibility', '==', 'invite_only')
      )
    )
  );

  // Direct getDoc: public club allowed, invite_only club DENIED for non-member
  await assertSucceeds(getDoc(doc(dbRegA, 'clubs', publicClubId)));
  await assertFails(getDoc(doc(dbRegA, 'clubs', privateClubId)));

  // Direct join into invite_only club is STRICTLY DENIED
  await assertFails(directJoinClubTx(dbRegA, REGULAR_A, privateClubId, 'Intruso'));

  // Direct join into public club SUCCEEDS atomically
  await assertSucceeds(
    directJoinClubTx(dbRegA, REGULAR_A, publicClubId, 'Exploradora A')
  );
  const joinedClubSnap = await assertSucceeds(
    getDoc(doc(dbRegA, 'clubs', publicClubId))
  );
  assert.equal(joinedClubSnap.data()?.memberCount, 2);
  assert.deepEqual(joinedClubSnap.data()?.memberUids, [CREATOR_UID, REGULAR_A]);

  // Invite-only club still accepts legitimate invite + request + founder approval flow
  const inviteToken = generateInviteToken();
  await assertSucceeds(
    setDoc(doc(dbCreator, 'clubInvites', inviteToken), {
      token: inviteToken,
      clubId: privateClubId,
      clubName: 'Sociedade Secreta',
      clubEmblemId: 'owl_crest',
      createdByUid: CREATOR_UID,
      founderNickname: 'Fundador',
      status: 'active',
      expiresAt: Timestamp.fromDate(new Date(Date.now() + 86_400_000)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    runTransaction(dbRegB, async (tx) => {
      tx.set(doc(dbRegB, 'clubs', privateClubId, 'joinRequests', REGULAR_B), {
        uid: REGULAR_B,
        clubId: privateClubId,
        inviteToken,
        nickname: 'Convidado B',
        pawnId: 'cat',
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        decidedAt: null,
        decidedByUid: null,
      });
      tx.set(doc(dbRegB, 'users', REGULAR_B, 'clubMembership', 'current'), {
        uid: REGULAR_B,
        status: 'pending',
        activeClubId: null,
        role: null,
        pendingClubId: privateClubId,
        pendingClubName: 'Sociedade Secreta',
        pendingInviteToken: inviteToken,
        updatedAt: serverTimestamp(),
      });
    })
  );
});

test('MV-04. Closed clubs cannot remain public, and users/{uid}.saveData stays strictly isolated across public clubs', async () => {
  const dbCreator = ctxDb(CREATOR_UID);
  const dbRegA = ctxDb(REGULAR_A);

  // Seed private v6 save for Creator
  let save = createDefaultSaveData(CREATOR_UID);
  save = completeOnboarding(save, {
    name: 'Criador Privado',
    readerTitle: 'Mestre',
    pawnId: 'owl',
  });
  save = addBook(save, {
    title: 'Livro Secreto',
    author: 'Autor Privado',
    genre: 'Fantasia',
    totalPages: 300,
    status: 'reading',
    personalReward: 'Chocolate',
  });
  const payload = buildUserCloudPayload({
    user: { uid: CREATOR_UID, displayName: 'Criador Privado', photoURL: null },
    saveData: save,
    migratedFromLocal: false,
    revision: 1,
  });
  await assertSucceeds(
    setDoc(doc(dbCreator, 'users', CREATOR_UID), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Create public club & let Regular A direct-join
  const publicClubId = await createClubWithVisibilityTx(dbCreator, CREATOR_UID, {
    name: 'Clube Público Temporário',
    visibility: 'public',
  });
  await directJoinClubTx(dbRegA, REGULAR_A, publicClubId, 'Leitor A');

  // Fellow member A STILL cannot read Creator's private users/{uid} document
  await assertFails(getDoc(doc(dbRegA, 'users', CREATOR_UID)));

  // Attempting to close a club while keeping visibility == 'public' must FAIL
  await assertFails(
    runTransaction(dbCreator, async (tx) => {
      const clubRef = doc(dbCreator, 'clubs', publicClubId);
      const snap = await tx.get(clubRef);
      const rev = (snap.data() as { revision: number }).revision;
      tx.update(clubRef, {
        status: 'closed',
        visibility: 'public',
        memberCount: 0,
        memberUids: [],
        revision: rev + 1,
        updatedAt: serverTimestamp(),
      });
      tx.delete(doc(dbCreator, 'clubs', publicClubId, 'members', CREATOR_UID));
      tx.delete(doc(dbCreator, 'clubs', publicClubId, 'members', REGULAR_A));
      tx.update(doc(dbCreator, 'users', CREATOR_UID, 'clubMembership', 'current'), {
        status: 'none',
        activeClubId: null,
        activeClubIds: [],
        role: null,
        pendingClubId: null,
        pendingClubName: null,
        pendingInviteToken: null,
        updatedAt: serverTimestamp(),
      });
      tx.update(doc(dbCreator, 'users', REGULAR_A, 'clubMembership', 'current'), {
        status: 'none',
        activeClubId: null,
        activeClubIds: [],
        role: null,
        pendingClubId: null,
        pendingClubName: null,
        pendingInviteToken: null,
        updatedAt: serverTimestamp(),
      });
    })
  );

  // Closing with visibility: 'invite_only' succeeds and removes club from public discovery
  await assertSucceeds(
    runTransaction(dbCreator, async (tx) => {
      const clubRef = doc(dbCreator, 'clubs', publicClubId);
      const snap = await tx.get(clubRef);
      const rev = (snap.data() as { revision: number }).revision;
      tx.update(clubRef, {
        status: 'closed',
        visibility: 'invite_only',
        memberCount: 0,
        memberUids: [],
        revision: rev + 1,
        updatedAt: serverTimestamp(),
      });
      tx.delete(doc(dbCreator, 'clubs', publicClubId, 'members', CREATOR_UID));
      tx.delete(doc(dbCreator, 'clubs', publicClubId, 'members', REGULAR_A));
      tx.update(doc(dbCreator, 'users', CREATOR_UID, 'clubMembership', 'current'), {
        status: 'none',
        activeClubId: null,
        activeClubIds: [],
        role: null,
        pendingClubId: null,
        pendingClubName: null,
        pendingInviteToken: null,
        updatedAt: serverTimestamp(),
      });
      tx.update(doc(dbCreator, 'users', REGULAR_A, 'clubMembership', 'current'), {
        status: 'none',
        activeClubId: null,
        activeClubIds: [],
        role: null,
        pendingClubId: null,
        pendingClubName: null,
        pendingInviteToken: null,
        updatedAt: serverTimestamp(),
      });
    })
  );

  const afterClosePublic = await assertSucceeds(
    getDocs(
      query(collection(dbRegA, 'clubs'), where('visibility', '==', 'public'))
    )
  );
  assert.equal(afterClosePublic.size, 0);
});
