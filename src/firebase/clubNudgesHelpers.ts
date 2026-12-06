import type { ClubMember, ClubNudge } from '@/src/types/club';
import type { PawnId } from '@/src/types/game';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_CLUB_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const VALID_DATE_KEY_REGEX =
  /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;
const VALID_PAWN_IDS: PawnId[] = ['owl', 'fox', 'cat', 'frog', 'wolf', 'turtle'];

/** Minimum server-side & client-side cooldown between two nudges to the same member (4 hours). */
export const CLUB_NUDGE_MIN_COOLDOWN_MS = 4 * 60 * 60 * 1000;

/** Incoming nudges remain visible as a gentle reminder for up to 36 hours unless dismissed. */
export const CLUB_NUDGE_VISIBLE_WINDOW_MS = 36 * 60 * 60 * 1000;

export const CLUB_NUDGE_ALLOWED_KEYS = [
  'id',
  'clubId',
  'senderUid',
  'recipientUid',
  'senderNickname',
  'senderPawnId',
  'dateKey',
  'sentAt',
  'dismissedDateKey',
] as const;

const DISMISSED_NUDGE_STORAGE_PREFIX = 'lendora_club_nudges_dismissed_v1';

export function isValidDateKey(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length === 10 &&
    VALID_DATE_KEY_REGEX.test(value)
  );
}

/**
 * Deterministic pair document ID `{senderUid}__{recipientUid}` matching firestore.rules.
 * Guarantees fixed cardinality (<= 30 docs per 6-member club) and atomic daily rate-limiting.
 */
export function buildClubNudgeDocId(
  senderUid: string,
  recipientUid: string
): string {
  return `${senderUid}__${recipientUid}`;
}

export function sanitizeNudgeNickname(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 40);
  return cleaned.length > 0 ? cleaned : 'Leitor';
}

export function sanitizeNudgePawnId(raw: unknown): PawnId {
  return VALID_PAWN_IDS.includes(raw as PawnId) ? (raw as PawnId) : 'owl';
}

/**
 * Rule-mirror validator for `clubs/{clubId}/nudges/{nudgeId}` payloads.
 * Used both defensively before Firestore writes and in unit tests.
 */
export function isValidClubNudgePayload(
  data: Record<string, unknown>,
  clubId: string,
  nudgeId: string
): boolean {
  const keys = Object.keys(data);
  if (keys.length !== CLUB_NUDGE_ALLOWED_KEYS.length) return false;
  for (const key of CLUB_NUDGE_ALLOWED_KEYS) {
    if (!(key in data)) return false;
  }

  if (!VALID_CLUB_ID_REGEX.test(clubId)) return false;
  if (!VALID_ID_REGEX.test(nudgeId)) return false;
  if (data.id !== nudgeId) return false;
  if (data.clubId !== clubId) return false;

  const senderUid = data.senderUid;
  const recipientUid = data.recipientUid;
  if (typeof senderUid !== 'string' || !VALID_ID_REGEX.test(senderUid)) {
    return false;
  }
  if (typeof recipientUid !== 'string' || !VALID_ID_REGEX.test(recipientUid)) {
    return false;
  }
  if (senderUid === recipientUid) return false;
  if (nudgeId !== `${senderUid}__${recipientUid}`) return false;

  const senderNickname = data.senderNickname;
  if (
    typeof senderNickname !== 'string' ||
    senderNickname.length < 1 ||
    senderNickname.length > 40
  ) {
    return false;
  }

  if (!VALID_PAWN_IDS.includes(data.senderPawnId as PawnId)) return false;
  if (!isValidDateKey(data.dateKey)) return false;

  const dismissedDateKey = data.dismissedDateKey;
  if (dismissedDateKey !== null && !isValidDateKey(dismissedDateKey)) {
    return false;
  }

  if (data.sentAt === null || data.sentAt === undefined) return false;
  return true;
}

export function parseClubNudgeDoc(
  id: string,
  clubId: string,
  raw: Record<string, unknown>,
  timestampToIso: (value: unknown) => string,
  timestampToMs: (value: unknown) => number
): ClubNudge | null {
  const senderUid = typeof raw.senderUid === 'string' ? raw.senderUid : '';
  const recipientUid =
    typeof raw.recipientUid === 'string' ? raw.recipientUid : '';
  const dateKey = isValidDateKey(raw.dateKey) ? raw.dateKey : '';
  if (!senderUid || !recipientUid || senderUid === recipientUid || !dateKey) {
    return null;
  }

  const dismissedDateKey = isValidDateKey(raw.dismissedDateKey)
    ? raw.dismissedDateKey
    : null;

  return {
    id,
    clubId: typeof raw.clubId === 'string' ? raw.clubId : clubId,
    senderUid,
    recipientUid,
    senderNickname: sanitizeNudgeNickname(String(raw.senderNickname ?? '')),
    senderPawnId: sanitizeNudgePawnId(raw.senderPawnId),
    dateKey,
    sentAt: timestampToIso(raw.sentAt),
    sentAtMs: timestampToMs(raw.sentAt),
    dismissedDateKey,
  };
}

/**
 * Checks whether a sender can send a new nudge to a recipient right now
 * without violating the 1-per-day + 4h anti-spam rules.
 */
export function canSendClubNudgeNow(params: {
  existingNudge: Pick<ClubNudge, 'dateKey' | 'sentAtMs'> | null | undefined;
  todayKey: string;
  nowMs: number;
}): boolean {
  const { existingNudge, todayKey, nowMs } = params;
  if (!isValidDateKey(todayKey)) return false;
  if (!existingNudge) return true;
  if (todayKey <= existingNudge.dateKey) return false;
  if (
    existingNudge.sentAtMs > 0 &&
    nowMs - existingNudge.sentAtMs < CLUB_NUDGE_MIN_COOLDOWN_MS
  ) {
    return false;
  }
  return true;
}

export function buildNudgeDismissKey(nudgeId: string, dateKey: string): string {
  return `${nudgeId}:${dateKey}`;
}

/**
 * Filters incoming nudges down to only active, recent, unread reminders
 * from current active club members (defense-in-depth).
 */
export function filterActiveIncomingNudges(params: {
  nudges: ClubNudge[];
  currentUserUid: string;
  activeMemberUids: string[];
  todayKey: string;
  nowMs: number;
  localDismissedKeys?: ReadonlySet<string>;
}): ClubNudge[] {
  const {
    nudges,
    currentUserUid,
    activeMemberUids,
    todayKey,
    nowMs,
    localDismissedKeys,
  } = params;
  const activeSet = new Set(activeMemberUids);

  return nudges
    .filter((nudge) => {
      if (nudge.recipientUid !== currentUserUid) return false;
      if (nudge.senderUid === currentUserUid) return false;
      if (!activeSet.has(nudge.senderUid)) return false;
      if (nudge.dismissedDateKey === nudge.dateKey) return false;
      if (
        localDismissedKeys?.has(buildNudgeDismissKey(nudge.id, nudge.dateKey))
      ) {
        return false;
      }

      // Keep nudges from today or sent within the active 36-hour reminder window
      const isToday = nudge.dateKey === todayKey;
      const isRecent =
        nudge.sentAtMs > 0 &&
        nowMs >= nudge.sentAtMs - 60_000 &&
        nowMs - nudge.sentAtMs <= CLUB_NUDGE_VISIBLE_WINDOW_MS;
      return isToday || isRecent;
    })
    .sort((a, b) => b.sentAtMs - a.sentAtMs);
}

/**
 * Merges Firestore outgoing nudges with the local daily cache to compute
 * which recipient UIDs were already nudged today (or are within cooldown).
 */
export function buildSentTodayRecipientMap(params: {
  outgoingNudges: ClubNudge[];
  todayKey: string;
  nowMs: number;
  localTodayMap?: Record<string, string>;
}): Record<string, string> {
  const { outgoingNudges, todayKey, nowMs, localTodayMap = {} } = params;
  const result: Record<string, string> = { ...localTodayMap };

  for (const nudge of outgoingNudges) {
    if (
      !canSendClubNudgeNow({
        existingNudge: nudge,
        todayKey,
        nowMs,
      })
    ) {
      result[nudge.recipientUid] = nudge.sentAt || nudge.dateKey;
    }
  }

  return result;
}

/**
 * Formats a concise, warm Portuguese headline for 1 or more active incoming nudges.
 */
export function formatIncomingNudgeHeadline(
  nudges: ClubNudge[],
  members?: ClubMember[]
): string {
  if (nudges.length === 0) return '';
  const memberByUid = new Map((members ?? []).map((m) => [m.uid, m.nickname]));
  const names = Array.from(
    new Set(
      nudges.map((n) => memberByUid.get(n.senderUid) || n.senderNickname)
    )
  );

  if (names.length === 1) {
    return `${names[0]} te deu um toque para ler`;
  }
  if (names.length === 2) {
    return `${names[0]} e ${names[1]} te deram um toque`;
  }
  return `${names[0]} e mais ${names.length - 1} pessoas te deram um toque`;
}

function getDismissedStorageKey(clubId: string, uid: string): string {
  return `${DISMISSED_NUDGE_STORAGE_PREFIX}:${clubId}:${uid}`;
}

export function loadLocalDismissedNudgeKeys(
  clubId: string,
  uid: string
): Set<string> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return new Set();
  }
  try {
    const raw = window.localStorage.getItem(
      getDismissedStorageKey(clubId, uid)
    );
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter((item): item is string => typeof item === 'string')
    );
  } catch {
    return new Set();
  }
}

export function saveLocalDismissedNudgeKeys(
  clubId: string,
  uid: string,
  keysToAdd: string[]
): Set<string> {
  const current = loadLocalDismissedNudgeKeys(clubId, uid);
  for (const k of keysToAdd) {
    if (k) current.add(k);
  }
  // Keep bounded (max 60 recent keys)
  const trimmed = Array.from(current).slice(-60);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(
        getDismissedStorageKey(clubId, uid),
        JSON.stringify(trimmed)
      );
    } catch {
      // Ignore private-mode / quota errors safely
    }
  }
  return new Set(trimmed);
}
