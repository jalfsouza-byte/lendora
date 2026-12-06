import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildClubNudgeDocId,
  buildNudgeDismissKey,
  buildSentTodayRecipientMap,
  canSendClubNudgeNow,
  CLUB_NUDGE_ALLOWED_KEYS,
  CLUB_NUDGE_MIN_COOLDOWN_MS,
  filterActiveIncomingNudges,
  formatIncomingNudgeHeadline,
  isValidClubNudgePayload,
  isValidDateKey,
  parseClubNudgeDoc,
} from '@/src/firebase/clubNudgesHelpers';
import type { ClubMember, ClubNudge } from '@/src/types/club';

const CLUB_ID = 'club_nudges_01';
const USER_A = 'uidSenderA_123456';
const USER_B = 'uidRecipientB_654';
const USER_C = 'uidSenderC_987654';

const TODAY = '2026-11-27';
const NOW_MS = Date.parse('2026-11-27T18:00:00.000Z');

function makeNudge(overrides?: Partial<ClubNudge>): ClubNudge {
  const senderUid = overrides?.senderUid ?? USER_A;
  const recipientUid = overrides?.recipientUid ?? USER_B;
  return {
    id: buildClubNudgeDocId(senderUid, recipientUid),
    clubId: CLUB_ID,
    senderUid,
    recipientUid,
    senderNickname: 'Ana',
    senderPawnId: 'owl',
    dateKey: TODAY,
    sentAt: '2026-11-27T15:00:00.000Z',
    sentAtMs: Date.parse('2026-11-27T15:00:00.000Z'),
    dismissedDateKey: null,
    ...(overrides ?? {}),
  };
}

test('1. ClubNudge payload validation enforces strict 9-key schema, pair doc ID, and blocks self-nudges & shadow fields', () => {
  const docId = buildClubNudgeDocId(USER_A, USER_B);
  assert.equal(docId, `${USER_A}__${USER_B}`);
  assert.equal(isValidDateKey('2026-11-27'), true);
  assert.equal(isValidDateKey('2026-13-01'), false);
  assert.equal(isValidDateKey('27-11-2026'), false);

  const validPayload: Record<string, unknown> = {
    id: docId,
    clubId: CLUB_ID,
    senderUid: USER_A,
    recipientUid: USER_B,
    senderNickname: 'Ana',
    senderPawnId: 'owl',
    dateKey: TODAY,
    sentAt: '2026-11-27T15:00:00.000Z',
    dismissedDateKey: null,
  };

  assert.equal(Object.keys(validPayload).length, CLUB_NUDGE_ALLOWED_KEYS.length);
  assert.equal(isValidClubNudgePayload(validPayload, CLUB_ID, docId), true);

  // Reject self-nudge
  const selfDocId = buildClubNudgeDocId(USER_A, USER_A);
  assert.equal(
    isValidClubNudgePayload(
      { ...validPayload, id: selfDocId, recipientUid: USER_A },
      CLUB_ID,
      selfDocId
    ),
    false
  );

  // Reject shadow/free-chat field
  assert.equal(
    isValidClubNudgePayload(
      { ...validPayload, message: 'Oi chat livre!' },
      CLUB_ID,
      docId
    ),
    false
  );

  // Reject mismatched doc ID
  assert.equal(
    isValidClubNudgePayload(validPayload, CLUB_ID, 'wrong_doc_id'),
    false
  );

  // Reject oversized nickname
  assert.equal(
    isValidClubNudgePayload(
      { ...validPayload, senderNickname: 'A'.repeat(41) },
      CLUB_ID,
      docId
    ),
    false
  );

  // Reject invalid dismissedDateKey
  assert.equal(
    isValidClubNudgePayload(
      { ...validPayload, dismissedDateKey: 'invalid-date' },
      CLUB_ID,
      docId
    ),
    false
  );
});

test('2. Anti-spam daily rate-limit and 4h cooldown strictly block repeat nudges without extra writes', () => {
  const existingToday = makeNudge({
    dateKey: '2026-11-27',
    sentAtMs: Date.parse('2026-11-27T10:00:00.000Z'),
  });

  // First-ever nudge -> allowed
  assert.equal(
    canSendClubNudgeNow({
      existingNudge: null,
      todayKey: '2026-11-27',
      nowMs: NOW_MS,
    }),
    true
  );

  // Same calendar day -> blocked
  assert.equal(
    canSendClubNudgeNow({
      existingNudge: existingToday,
      todayKey: '2026-11-27',
      nowMs: NOW_MS,
    }),
    false
  );

  // Earlier dateKey rollback -> blocked
  assert.equal(
    canSendClubNudgeNow({
      existingNudge: existingToday,
      todayKey: '2026-11-26',
      nowMs: NOW_MS,
    }),
    false
  );

  // Next calendar day but within 4h cooldown -> blocked (prevents timezone spam)
  const lateNight = makeNudge({
    dateKey: '2026-11-27',
    sentAtMs: Date.parse('2026-11-27T23:30:00.000Z'),
  });
  assert.equal(
    canSendClubNudgeNow({
      existingNudge: lateNight,
      todayKey: '2026-11-28',
      nowMs: Date.parse('2026-11-27T23:30:00.000Z') + CLUB_NUDGE_MIN_COOLDOWN_MS - 60_000,
    }),
    false
  );

  // Next calendar day and >= 4h later -> allowed
  assert.equal(
    canSendClubNudgeNow({
      existingNudge: lateNight,
      todayKey: '2026-11-28',
      nowMs: Date.parse('2026-11-27T23:30:00.000Z') + CLUB_NUDGE_MIN_COOLDOWN_MS + 1000,
    }),
    true
  );

  // Merged outgoing map reflects server & local nudges
  const sentMap = buildSentTodayRecipientMap({
    outgoingNudges: [existingToday],
    todayKey: '2026-11-27',
    nowMs: NOW_MS,
    localTodayMap: { [USER_C]: '2026-11-27T12:00:00.000Z' },
  });
  assert.ok(sentMap[USER_B]);
  assert.ok(sentMap[USER_C]);
});

test('3. Incoming nudge filter enforces active membership, dismissal, recency window, and warm headlines', () => {
  const validToday = makeNudge({
    senderUid: USER_A,
    recipientUid: USER_B,
    senderNickname: 'Ana',
    dateKey: TODAY,
    sentAtMs: NOW_MS - 60 * 60 * 1000,
  });
  const secondSender = makeNudge({
    senderUid: USER_C,
    recipientUid: USER_B,
    senderNickname: 'Carlos',
    senderPawnId: 'fox',
    dateKey: TODAY,
    sentAtMs: NOW_MS - 10 * 60 * 1000,
  });
  const alreadyDismissedServer = makeNudge({
    senderUid: 'uidD_1234',
    recipientUid: USER_B,
    senderNickname: 'Davi',
    dateKey: TODAY,
    dismissedDateKey: TODAY,
    sentAtMs: NOW_MS - 30 * 60 * 1000,
  });
  const staleOld = makeNudge({
    senderUid: 'uidE_1234',
    recipientUid: USER_B,
    senderNickname: 'Eva',
    dateKey: '2026-11-20',
    sentAtMs: Date.parse('2026-11-20T12:00:00.000Z'),
  });
  const removedMember = makeNudge({
    senderUid: 'uidRemoved_99',
    recipientUid: USER_B,
    senderNickname: 'ExMembro',
    dateKey: TODAY,
    sentAtMs: NOW_MS - 5 * 60 * 1000,
  });

  const filtered = filterActiveIncomingNudges({
    nudges: [
      validToday,
      secondSender,
      alreadyDismissedServer,
      staleOld,
      removedMember,
    ],
    currentUserUid: USER_B,
    activeMemberUids: [USER_A, USER_B, USER_C, 'uidD_1234', 'uidE_1234'],
    todayKey: TODAY,
    nowMs: NOW_MS,
  });

  assert.equal(filtered.length, 2);
  // Newest first
  assert.equal(filtered[0].senderUid, USER_C);
  assert.equal(filtered[1].senderUid, USER_A);

  // Local dismissal immediately hides dismissed nudge
  const dismissedKey = buildNudgeDismissKey(secondSender.id, secondSender.dateKey);
  const afterLocalDismiss = filterActiveIncomingNudges({
    nudges: filtered,
    currentUserUid: USER_B,
    activeMemberUids: [USER_A, USER_B, USER_C],
    todayKey: TODAY,
    nowMs: NOW_MS,
    localDismissedKeys: new Set([dismissedKey]),
  });
  assert.equal(afterLocalDismiss.length, 1);
  assert.equal(afterLocalDismiss[0].senderUid, USER_A);

  // Headlines
  const sampleMembers: ClubMember[] = [
    {
      uid: USER_A,
      clubId: CLUB_ID,
      nickname: 'Ana Clara',
      pawnId: 'owl',
      role: 'founder',
      status: 'active',
      joinedAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
      sharingPreferences: {
        shareBoardPosition: false,
        shareLibrarySummary: false,
        shareChronicleEvents: false,
        shareClubRankings: false,
      },
    },
  ];
  assert.equal(
    formatIncomingNudgeHeadline([validToday], sampleMembers),
    'Ana Clara te deu um toque para ler'
  );
  assert.equal(
    formatIncomingNudgeHeadline([secondSender, validToday], sampleMembers),
    'Carlos e Ana Clara te deram um toque'
  );

  // Parser skips invalid self-nudge docs cleanly
  const parsedBad = parseClubNudgeDoc(
    `${USER_A}__${USER_A}`,
    CLUB_ID,
    {
      senderUid: USER_A,
      recipientUid: USER_A,
      dateKey: TODAY,
      senderNickname: 'Ana',
      senderPawnId: 'owl',
      sentAt: '2026-11-27T15:00:00.000Z',
      dismissedDateKey: null,
    },
    (v) => String(v),
    () => NOW_MS
  );
  assert.equal(parsedBad, null);
});

test('4. Firestore rules and blueprint enforce ClubNudge invariants while preserving E1/E2/E3A/S1/S2 rules intact', () => {
  const rulesText = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  assert.match(rulesText, /function isValidDateKey\(/);
  assert.match(rulesText, /function isValidClubNudgeDoc\(/);
  assert.match(rulesText, /match \/nudges\/\{nudgeId\}/);
  assert.match(rulesText, /request\.resource\.data\.dateKey > resource\.data\.dateKey/);
  assert.match(rulesText, /duration\.value\(4, 'h'\)/);
  assert.match(rulesText, /resource\.data\.recipientUid == request\.auth\.uid/);
  // Existing rules preserved
  assert.match(rulesText, /match \/users\/\{userId\}/);
  assert.match(rulesText, /match \/progress\/\{memberUid\}/);
  assert.match(rulesText, /match \/rankings\/\{memberUid\}/);
  assert.match(rulesText, /match \/sharedBooks\/\{bookId\}/);

  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8')
  ) as {
    entities: Record<string, unknown>;
    firestore: Record<string, unknown>;
  };
  assert.ok(blueprint.entities.ClubNudge);
  assert.ok(blueprint.firestore['/clubs/{clubId}/nudges/{nudgeId}']);
});

test('5. ClubNudgeBanner and navigation bars highlight active incoming nudges with editorial palette and accessible controls', () => {
  const bannerSrc = fs.readFileSync(
    path.resolve('src/components/club/ClubNudgeBanner.tsx'),
    'utf8'
  );
  const desktopNavSrc = fs.readFileSync(
    path.resolve('src/components/DesktopSidebarNav.tsx'),
    'utf8'
  );
  const mobileNavSrc = fs.readFileSync(
    path.resolve('src/components/MobileBottomNav.tsx'),
    'utf8'
  );
  const topNavSrc = fs.readFileSync(
    path.resolve('src/components/TopNav.tsx'),
    'utf8'
  );
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');

  // Prominent editorial banner structure & preserved accessibility attributes
  assert.match(bannerSrc, /data-testid="club-nudge-banner"/);
  assert.match(bannerSrc, /aria-label="Lembrete de incentivo do clube"/);
  assert.match(bannerSrc, /aria-label="Dispensar toque do clube"/);
  assert.match(bannerSrc, /#FAF5E8/);
  assert.match(bannerSrc, /#F2EBD9/);
  assert.match(bannerSrc, /#231B15/);
  assert.match(bannerSrc, /#145338/);
  assert.match(bannerSrc, /#F5CE52/);
  assert.match(bannerSrc, /PawnAvatar/);
  assert.match(bannerSrc, /Toque do Clube/);
  assert.match(bannerSrc, /<span>Ler<\/span>/);
  assert.match(bannerSrc, /Dispensar/);

  // Navigation active nudge indicators (Desktop, Mobile Bottom, Mobile Top)
  assert.match(desktopNavSrc, /clubNudgeCount/);
  assert.match(desktopNavSrc, /data-testid="desktop-club-nudge-badge"/);
  assert.match(mobileNavSrc, /clubNudgeCount/);
  assert.match(mobileNavSrc, /mobile-club-nudge-badge/);
  assert.match(topNavSrc, /clubNudgeCount/);
  assert.match(topNavSrc, /data-testid="topnav-club-nudge-button"/);

  // Wired in App.tsx without hiding banner on idle Central de Leitura
  assert.match(appSrc, /clubNudgeCount=\{activeIncomingNudges\.length\}/);
  assert.match(
    appSrc,
    /!readingModeLocked &&\s*activeIncomingNudges\.length > 0 &&\s*currentScreen !== 'club'/
  );
});

