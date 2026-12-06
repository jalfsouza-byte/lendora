import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildClubInviteShareText,
  buildClubInviteUrl,
  buildWhatsAppInviteUrl,
  clearPendingClubInvite,
  extractInviteTokenFromInput,
  generateClubId,
  generateInviteToken,
  getPendingClubInvite,
  isValidClubIdFormat,
  isValidInviteTokenFormat,
  sanitizeClubDescription,
  sanitizeClubEmblemId,
  sanitizeClubName,
  sanitizeClubNickname,
  savePendingClubInvite,
} from '@/src/firebase/clubInviteStorage';

test('generateClubId and generateInviteToken produce unpredictable high-entropy IDs matching Firestore Rules regex', () => {
  const seenClubIds = new Set<string>();
  const seenTokens = new Set<string>();

  for (let i = 0; i < 40; i += 1) {
    const clubId = generateClubId();
    const token = generateInviteToken();
    assert.equal(isValidClubIdFormat(clubId), true, `invalid clubId: ${clubId}`);
    assert.equal(
      isValidInviteTokenFormat(token),
      true,
      `invalid invite token: ${token}`
    );
    assert.ok(token.startsWith('inv_'));
    assert.ok(token.length >= 24, `token too short: ${token.length}`);
    assert.equal(seenClubIds.has(clubId), false, 'duplicate clubId');
    assert.equal(seenTokens.has(token), false, 'duplicate invite token');
    seenClubIds.add(clubId);
    seenTokens.add(token);
  }

  // Reject predictable / malformed tokens
  assert.equal(isValidInviteTokenFormat('123456'), false);
  assert.equal(isValidInviteTokenFormat('inv_short'), false);
  assert.equal(isValidInviteTokenFormat('has spaces invalid token'), false);
  assert.equal(isValidClubIdFormat('bad id!'), false);
});

test('extractInviteTokenFromInput extracts token from full URLs, WhatsApp messages, and raw tokens', () => {
  const token = generateInviteToken();
  const fullUrl = buildClubInviteUrl(
    token,
    'https://ais-pre-edstkfeqzsiq3tz2ywmkl6-772708763713.us-west2.run.app',
    '/'
  );
  assert.equal(
    fullUrl,
    `https://ais-pre-edstkfeqzsiq3tz2ywmkl6-772708763713.us-west2.run.app/?invite=${token}`
  );

  // From full URL
  assert.equal(extractInviteTokenFromInput(fullUrl), token);

  // From WhatsApp invite text pasted by friend
  const shareText = buildClubInviteShareText('Clube da Coruja Noturna', fullUrl);
  assert.equal(extractInviteTokenFromInput(shareText), token);

  // From raw token with surrounding whitespace
  assert.equal(extractInviteTokenFromInput(`  ${token}  `), token);

  // Garbage returns null
  assert.equal(
    extractInviteTokenFromInput('https://example.com/?invite=123'),
    null
  );
  assert.equal(extractInviteTokenFromInput('oi tudo bem'), null);
});

test('WhatsApp share text and URL never include emails, UIDs, or private save data', () => {
  const token = generateInviteToken();
  const inviteUrl = buildClubInviteUrl(token, 'https://lendora.example', '/');
  const shareText = buildClubInviteShareText('Leitores do Bosque', inviteUrl);
  const waUrl = buildWhatsAppInviteUrl('Leitores do Bosque', inviteUrl);

  assert.ok(shareText.includes('Leitores do Bosque'));
  assert.ok(shareText.includes(inviteUrl));
  assert.equal(shareText.includes('@'), false, 'must not contain email');
  assert.equal(shareText.includes('uid'), false, 'must not contain UID');
  assert.ok(waUrl.startsWith('https://wa.me/?text='));
  assert.ok(decodeURIComponent(waUrl).includes(inviteUrl));
});

test('savePendingClubInvite preserves invite across simulated browser redirect and clears cleanly', () => {
  const memSession = new Map<string, string>();
  const memLocal = new Map<string, string>();
  const makeStorage = (map: Map<string, string>): Storage =>
    ({
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
      clear: () => map.clear(),
      key: (idx: number) => Array.from(map.keys())[idx] ?? null,
      get length() {
        return map.size;
      },
    }) as Storage;

  const g = globalThis as {
    sessionStorage?: Storage;
    localStorage?: Storage;
  };
  const origSession = g.sessionStorage;
  const origLocal = g.localStorage;
  g.sessionStorage = makeStorage(memSession);
  g.localStorage = makeStorage(memLocal);

  try {
    const token = generateInviteToken();
    savePendingClubInvite(token);
    assert.equal(getPendingClubInvite(), token);

    // Simulate OAuth redirect where sessionStorage might be cleared but localStorage survives
    memSession.clear();
    assert.equal(getPendingClubInvite(), token);

    clearPendingClubInvite();
    assert.equal(getPendingClubInvite(), null);
  } finally {
    if (origSession === undefined) delete g.sessionStorage;
    else g.sessionStorage = origSession;
    if (origLocal === undefined) delete g.localStorage;
    else g.localStorage = origLocal;
  }
});

test('sanitizers enforce blueprint field length limits and safe defaults', () => {
  assert.equal(sanitizeClubName('   Clube   dos   Livros   '), 'Clube dos Livros');
  assert.equal(sanitizeClubName('A'.repeat(90)).length, 50);
  assert.equal(sanitizeClubDescription('B'.repeat(300)).length, 200);
  assert.equal(sanitizeClubNickname('   '), 'Leitor Aventureiro');
  assert.equal(sanitizeClubNickname('C'.repeat(80)).length, 40);
  assert.equal(sanitizeClubEmblemId('star_tower'), 'star_tower');
  assert.equal(sanitizeClubEmblemId('invalid_emblem'), 'owl_crest');
});
