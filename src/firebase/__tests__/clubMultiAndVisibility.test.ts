import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  DEFAULT_CLUB_VISIBILITY,
  MULTI_CLUB_CREATOR_MAX_CLUBS,
  MULTI_CLUB_CREATOR_UID,
  isMultiClubCreator,
  type AdventureClub,
} from '@/src/types/club';
import {
  canUserAddAnotherClub,
  extractActiveClubIds,
  filterDiscoverablePublicClubs,
  normalizeClubVisibility,
} from '@/src/firebase/clubService';

const CREATOR_UID = 'u17y90ET7lgZKI9FK4Lkh7tGAIx1';
const REGULAR_UID = 'u22y90ET7lgZKI9FK4Lkh7tGAIx2';

function makeClub(overrides: Partial<AdventureClub> = {}): AdventureClub {
  return {
    id: overrides.id ?? 'club_alpha123',
    name: overrides.name ?? 'Clube das Estrelas',
    description: overrides.description ?? 'Leitura leve toda semana.',
    emblemId: overrides.emblemId ?? 'owl_crest',
    founderUid: overrides.founderUid ?? CREATOR_UID,
    status: overrides.status ?? 'active',
    visibility: overrides.visibility ?? 'public',
    memberCount: overrides.memberCount ?? 2,
    memberUids: overrides.memberUids ?? [CREATOR_UID, REGULAR_UID],
    maxMembers: overrides.maxMembers ?? 6,
    revision: overrides.revision ?? 1,
    createdAt: overrides.createdAt ?? '2026-11-26T10:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-11-26T10:00:00.000Z',
  };
}

test('isMultiClubCreator strictly authorizes only UID u17y90ET7lgZKI9FK4Lkh7tGAIx1', () => {
  assert.equal(MULTI_CLUB_CREATOR_UID, CREATOR_UID);
  assert.equal(MULTI_CLUB_CREATOR_MAX_CLUBS, 10);
  assert.equal(isMultiClubCreator(CREATOR_UID), true);
  assert.equal(isMultiClubCreator(REGULAR_UID), false);
  assert.equal(isMultiClubCreator(`${CREATOR_UID} `), false);
  assert.equal(isMultiClubCreator(CREATOR_UID.toLowerCase()), false);
  assert.equal(isMultiClubCreator(''), false);
  assert.equal(isMultiClubCreator(null), false);
  assert.equal(isMultiClubCreator(undefined), false);
});

test('canUserAddAnotherClub enforces max 1 club for regular users and up to 10 for the authorized creator', () => {
  // Regular user: 0 clubs -> allowed; 1 club -> blocked with already-in-club
  assert.deepEqual(canUserAddAnotherClub(REGULAR_UID, []), {
    allowed: true,
  });
  assert.deepEqual(canUserAddAnotherClub(REGULAR_UID, ['club_1']), {
    allowed: false,
    reason: 'already-in-club',
  });

  // Authorized creator: 0..9 clubs -> allowed; 10 clubs -> blocked with max-clubs-reached
  for (let count = 0; count < MULTI_CLUB_CREATOR_MAX_CLUBS; count += 1) {
    const ids = Array.from({ length: count }, (_, i) => `club_${i + 1}`);
    assert.deepEqual(canUserAddAnotherClub(CREATOR_UID, ids), {
      allowed: true,
    });
  }

  const tenClubs = Array.from(
    { length: MULTI_CLUB_CREATOR_MAX_CLUBS },
    (_, i) => `club_${i + 1}`
  );
  assert.deepEqual(canUserAddAnotherClub(CREATOR_UID, tenClubs), {
    allowed: false,
    reason: 'max-clubs-reached',
  });
});

test('extractActiveClubIds handles undefined, legacy activeClubId-only, activeClubIds array, and deduplication', () => {
  assert.deepEqual(extractActiveClubIds(undefined), []);
  assert.deepEqual(extractActiveClubIds({ activeClubId: null }), []);
  assert.deepEqual(extractActiveClubIds({ activeClubId: 'club_legacy_1' }), [
    'club_legacy_1',
  ]);
  assert.deepEqual(
    extractActiveClubIds({
      activeClubId: 'club_b',
      activeClubIds: ['club_a', 'club_b', 'club_a', '', 123],
    }),
    ['club_a', 'club_b']
  );
  assert.deepEqual(
    extractActiveClubIds({
      activeClubId: 'club_c',
      activeClubIds: ['club_a', 'club_b'],
    }),
    ['club_c', 'club_a', 'club_b']
  );
});

test('normalizeClubVisibility defaults legacy/missing values safely to invite_only and supports explicit creation default', () => {
  assert.equal(DEFAULT_CLUB_VISIBILITY, 'public');
  assert.equal(normalizeClubVisibility('public'), 'public');
  assert.equal(normalizeClubVisibility('invite_only'), 'invite_only');
  assert.equal(normalizeClubVisibility(undefined), 'invite_only');
  assert.equal(normalizeClubVisibility(null), 'invite_only');
  assert.equal(normalizeClubVisibility('invalid_value'), 'invite_only');
  assert.equal(normalizeClubVisibility(undefined, 'public'), 'public');
});

test('filterDiscoverablePublicClubs returns only active public clubs, hides invite_only/closed, searches accent-insensitively, and prioritizes open spots', () => {
  const clubs: AdventureClub[] = [
    makeClub({
      id: 'club_full_pub',
      name: 'Clube Cheio de Ficção',
      description: 'Já lotado',
      visibility: 'public',
      status: 'active',
      memberCount: 6,
      maxMembers: 6,
    }),
    makeClub({
      id: 'club_open_pub_1',
      name: 'Café & Crônicas',
      description: 'Leitura de fantasia e clássicos',
      visibility: 'public',
      status: 'active',
      memberCount: 3,
      maxMembers: 6,
    }),
    makeClub({
      id: 'club_private',
      name: 'Café Secreto dos Amigos',
      description: 'Clube fechado por convite',
      visibility: 'invite_only',
      status: 'active',
      memberCount: 2,
      maxMembers: 6,
    }),
    makeClub({
      id: 'club_closed_pub',
      name: 'Café Encerrado',
      description: 'Clube já encerrado',
      visibility: 'public',
      status: 'closed',
      memberCount: 0,
      maxMembers: 6,
    }),
    makeClub({
      id: 'club_open_pub_2',
      name: 'Aventura Noturna',
      description: 'Capítulos antes de dormir',
      visibility: 'public',
      status: 'active',
      memberCount: 1,
      maxMembers: 6,
    }),
  ];

  // Unfiltered: only active + public clubs, open spots first (alphabetical pt-BR), then full clubs
  const allPublic = filterDiscoverablePublicClubs(clubs);
  assert.deepEqual(
    allPublic.map((c) => c.id),
    ['club_open_pub_2', 'club_open_pub_1', 'club_full_pub']
  );

  // Accent-insensitive search for "cafe": matches public "Café & Crônicas" ONLY (excludes private & closed!)
  const cafeSearch = filterDiscoverablePublicClubs(clubs, 'cafe');
  assert.deepEqual(
    cafeSearch.map((c) => c.id),
    ['club_open_pub_1']
  );

  // Search by description ("dormir")
  const descSearch = filterDiscoverablePublicClubs(clubs, 'DORMIR');
  assert.deepEqual(
    descSearch.map((c) => c.id),
    ['club_open_pub_2']
  );
});

test('firestore.rules and ClubView.tsx enforce multi-club creator guard, visibility rules, and preserve users/{uid} privacy', () => {
  const rulesText = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  assert.match(rulesText, /function isMultiClubCreator\(uid\)/);
  assert.match(rulesText, /u17y90ET7lgZKI9FK4Lkh7tGAIx1/);
  assert.match(rulesText, /function canJoinOrCreateClub\(uid\)/);
  assert.match(rulesText, /data\.visibility in \['public', 'invite_only'\]/);
  assert.match(rulesText, /resource\.data\.visibility == 'public'/);
  assert.match(rulesText, /allow get: if isOwner\(userId\);/);
  assert.match(rulesText, /allow list: if false;/);

  const clubViewText = fs.readFileSync(
    path.resolve('src/components/ClubView.tsx'),
    'utf8'
  );
  assert.match(clubViewText, /Visível na busca para todos/);
  assert.match(clubViewText, /Apenas por convite/);
  assert.match(clubViewText, /Explorar abertos/);
  assert.match(clubViewText, /isMultiClubCreator/);
});
