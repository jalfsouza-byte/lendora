import {
  BOARD_ROUTE_VERSION_CLASSIC,
  BOARD_ROUTE_VERSION_EXPEDITION,
  CLASSIC_BOARD_LENGTH,
  EXPEDITION_BOARD_LENGTH,
  getTerritoryForTile,
} from '@/src/config/boardConfig';
import type {
  ClubMember,
  ClubMemberProgress,
  SharedProgressSnapshot,
} from '@/src/types/club';
import type {
  BoardRouteVersion,
  GameSaveData,
  JourneyPlayerMarker,
  PawnId,
} from '@/src/types/game';

const VALID_PAWN_IDS: PawnId[] = ['owl', 'fox', 'cat', 'frog', 'wolf', 'turtle'];
const PENDING_CLUB_PROGRESS_KEY_PREFIX = 'lendora_pending_club_progress_v1';

function sanitizePawnId(raw: unknown): PawnId {
  return VALID_PAWN_IDS.includes(raw as PawnId) ? (raw as PawnId) : 'owl';
}

function sanitizeRouteVersion(raw: unknown): BoardRouteVersion {
  return raw === BOARD_ROUTE_VERSION_CLASSIC
    ? BOARD_ROUTE_VERSION_CLASSIC
    : BOARD_ROUTE_VERSION_EXPEDITION;
}

function clampTileForRoute(tile: number, routeVersion: BoardRouteVersion): number {
  const maxTile =
    routeVersion === BOARD_ROUTE_VERSION_CLASSIC
      ? CLASSIC_BOARD_LENGTH
      : EXPEDITION_BOARD_LENGTH;
  const rounded = Number.isFinite(tile) ? Math.round(tile) : 1;
  return Math.max(1, Math.min(maxTile, rounded));
}

function clampNonNegativeInt(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.floor(value)));
}

/**
 * Extracts ONLY the minimal shared board-position snapshot from an individual GameSaveData.
 * Private data (books, ratings, mission history, reward ledger, trophies, etc.) is never included.
 */
export function buildSharedProgressSnapshotFromSave(
  saveData: GameSaveData
): SharedProgressSnapshot {
  const routeVersion = sanitizeRouteVersion(saveData.board?.routeVersion);
  const currentTile = clampTileForRoute(
    Number(saveData.board?.currentTile ?? 1),
    routeVersion
  );
  const lapsCompleted = clampNonNegativeInt(
    Number(saveData.board?.lapsCompleted ?? 0),
    500
  );
  const totalSteps = clampNonNegativeInt(
    Number(saveData.board?.totalSteps ?? 0),
    1_000_000
  );
  const pawnId = sanitizePawnId(saveData.profile?.pawnId);

  return {
    pawnId,
    currentTile,
    lapsCompleted,
    totalSteps,
    routeVersion,
  };
}

/**
 * Deterministic fingerprint used to deduplicate shared-progress writes across
 * non-board edits (e.g., library ratings, timer ticks) and multiple open browser tabs.
 */
export function getSharedProgressFingerprint(
  snapshot: SharedProgressSnapshot
): string {
  return [
    snapshot.pawnId,
    snapshot.routeVersion,
    snapshot.currentTile,
    snapshot.lapsCompleted,
    snapshot.totalSteps,
  ].join('|');
}

/**
 * Returns true strictly when the published shared progress differs from the local snapshot.
 */
export function hasSharedProgressChanged(
  remote: SharedProgressSnapshot | null | undefined,
  local: SharedProgressSnapshot
): boolean {
  if (!remote) return true;
  return getSharedProgressFingerprint(remote) !== getSharedProgressFingerprint(local);
}

/**
 * Parses a raw Firestore document from `clubs/{clubId}/progress/{uid}` safely.
 */
export function parseClubProgressDoc(
  uid: string,
  clubId: string,
  raw: Record<string, unknown>,
  timestampToIso: (val: unknown) => string = defaultTimestampToIso
): ClubMemberProgress {
  const routeVersion = sanitizeRouteVersion(raw.routeVersion);
  const currentTile = clampTileForRoute(Number(raw.currentTile ?? 1), routeVersion);
  const lapsCompleted = clampNonNegativeInt(Number(raw.lapsCompleted ?? 0), 500);
  const totalSteps = clampNonNegativeInt(Number(raw.totalSteps ?? 0), 1_000_000);
  const revision = Math.max(1, clampNonNegativeInt(Number(raw.revision ?? 1), 10_000_000));

  return {
    uid: typeof raw.uid === 'string' && raw.uid.trim() ? raw.uid : uid,
    clubId: typeof raw.clubId === 'string' && raw.clubId.trim() ? raw.clubId : clubId,
    pawnId: sanitizePawnId(raw.pawnId),
    currentTile,
    lapsCompleted,
    totalSteps,
    routeVersion,
    revision,
    updatedAt: timestampToIso(raw.updatedAt),
  };
}

function defaultTimestampToIso(value: unknown): string {
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string' && value.trim()) return value;
  return new Date().toISOString();
}

/**
 * Guards against out-of-order / stale snapshots overwriting a newer revision
 * for the same member during concurrent multi-tab or reconnect delivery.
 */
export function shouldAcceptIncomingProgress(
  current: ClubMemberProgress | undefined,
  incoming: ClubMemberProgress
): boolean {
  if (!current) return true;
  if (incoming.revision > current.revision) return true;
  if (incoming.revision < current.revision) return false;
  // Equal revision: accept if payload actually changed (e.g. server timestamp resolved from pending write)
  return (
    hasSharedProgressChanged(current, incoming) ||
    incoming.updatedAt >= current.updatedAt
  );
}

/**
 * Returns percentage progress along the member's route (160 tiles for Grande Expedição, 40 for Classic).
 */
export function getExplorerProgressPercent(
  tileIndex: number,
  routeVersion: BoardRouteVersion = BOARD_ROUTE_VERSION_EXPEDITION
): number {
  const maxLen =
    routeVersion === BOARD_ROUTE_VERSION_CLASSIC
      ? CLASSIC_BOARD_LENGTH
      : EXPEDITION_BOARD_LENGTH;
  const clamped = clampTileForRoute(tileIndex, routeVersion);
  return Math.max(1, Math.min(100, Math.round((clamped / maxLen) * 100)));
}

/**
 * Builds the list of fellow club explorer markers (excluding currentUserUid) ready for
 * JourneyView and JourneySidePanel.
 *
 * Privacy & consistency guarantees:
 * - Only active members present in `members` are included (removed/departing members vanish immediately).
 * - Trail visibility is automatic for every active club member while in the club.
 * - By default only renders fellow explorers with a confirmed progress snapshot on the map
 *   (avoiding misleading Casa 1 ghosts before first sync).
 */
export function buildClubExplorerMarkers(params: {
  currentUserUid: string | null | undefined;
  members: ClubMember[];
  progressByUid: Record<string, ClubMemberProgress>;
  includeUnpublished?: boolean;
}): JourneyPlayerMarker[] {
  const {
    currentUserUid,
    members,
    progressByUid,
    includeUnpublished = false,
  } = params;
  if (!currentUserUid || members.length === 0) return [];

  const markers: JourneyPlayerMarker[] = [];

  for (const member of members) {
    if (member.status !== 'active') continue;
    if (member.uid === currentUserUid) continue;

    const progress = progressByUid[member.uid];
    if (!progress && !includeUnpublished) continue;

    const routeVersion: BoardRouteVersion = progress
      ? progress.routeVersion
      : BOARD_ROUTE_VERSION_EXPEDITION;
    const tileIndex = progress
      ? clampTileForRoute(progress.currentTile, routeVersion)
      : 1;
    const territory = getTerritoryForTile(tileIndex);

    markers.push({
      id: member.uid,
      name: member.nickname,
      pawnId: progress ? progress.pawnId : member.pawnId,
      tileIndex,
      isCurrentUser: false,
      lapsCompleted: progress ? progress.lapsCompleted : 0,
      totalSteps: progress ? progress.totalSteps : 0,
      routeVersion,
      territoryName: territory.name,
      role: member.role,
      updatedAt: progress ? progress.updatedAt : member.joinedAt,
      hasPublishedProgress: Boolean(progress),
    });
  }

  // Stable, non-competitive ordering: founder first, then join order (never ranked by steps)
  const memberOrder = new Map(members.map((m, idx) => [m.uid, idx]));
  markers.sort(
    (a, b) => (memberOrder.get(a.id) ?? 99) - (memberOrder.get(b.id) ?? 99)
  );

  return markers;
}

export interface ClubJourneyRosterItem {
  uid: string;
  name: string;
  pawnId: PawnId;
  role: ClubMember['role'];
  isCurrentUser: boolean;
  shareBoardPosition: boolean;
  hasPublishedProgress: boolean;
  tileIndex: number | null;
  maxTiles: number;
  lapsCompleted: number;
  lapNumber: number;
  totalSteps: number;
  routeVersion: BoardRouteVersion;
  territoryName: string | null;
  progressPercent: number;
  updatedAt: string | null;
  canLocateOnBoard: boolean;
}

/**
 * Builds the non-competitive "Exploradores na Jornada" roster for ClubView,
 * including the current player and all fellow members with explicit privacy states.
 */
export function buildClubJourneyRoster(params: {
  currentUserUid: string | null | undefined;
  ownSnapshot: SharedProgressSnapshot | null;
  members: ClubMember[];
  progressByUid: Record<string, ClubMemberProgress>;
}): ClubJourneyRosterItem[] {
  const { currentUserUid, ownSnapshot, members, progressByUid } = params;
  if (!currentUserUid || members.length === 0) return [];

  const items: ClubJourneyRosterItem[] = [];

  for (const member of members) {
    if (member.status !== 'active') continue;
    const isCurrentUser = member.uid === currentUserUid;
    const progress = progressByUid[member.uid];

    if (isCurrentUser) {
      const snap = progress ?? ownSnapshot;
      const routeVersion: BoardRouteVersion =
        snap?.routeVersion ?? BOARD_ROUTE_VERSION_EXPEDITION;
      const tileIndex = snap
        ? clampTileForRoute(snap.currentTile, routeVersion)
        : 1;
      const lapsCompleted = snap?.lapsCompleted ?? 0;
      const territory = getTerritoryForTile(tileIndex);
      items.push({
        uid: member.uid,
        name: member.nickname,
        pawnId: snap?.pawnId ?? member.pawnId,
        role: member.role,
        isCurrentUser: true,
        shareBoardPosition: true,
        hasPublishedProgress: Boolean(progress),
        tileIndex,
        maxTiles:
          routeVersion === BOARD_ROUTE_VERSION_CLASSIC
            ? CLASSIC_BOARD_LENGTH
            : EXPEDITION_BOARD_LENGTH,
        lapsCompleted,
        lapNumber: lapsCompleted + 1,
        totalSteps: snap?.totalSteps ?? 0,
        routeVersion,
        territoryName: territory.name,
        progressPercent: getExplorerProgressPercent(tileIndex, routeVersion),
        updatedAt: progress?.updatedAt ?? null,
        canLocateOnBoard: true,
      });
      continue;
    }

    if (!progress) {
      items.push({
        uid: member.uid,
        name: member.nickname,
        pawnId: member.pawnId,
        role: member.role,
        isCurrentUser: false,
        shareBoardPosition: true,
        hasPublishedProgress: false,
        tileIndex: null,
        maxTiles: EXPEDITION_BOARD_LENGTH,
        lapsCompleted: 0,
        lapNumber: 1,
        totalSteps: 0,
        routeVersion: BOARD_ROUTE_VERSION_EXPEDITION,
        territoryName: null,
        progressPercent: 0,
        updatedAt: null,
        canLocateOnBoard: false,
      });
      continue;
    }

    const routeVersion = progress.routeVersion;
    const tileIndex = clampTileForRoute(progress.currentTile, routeVersion);
    const territory = getTerritoryForTile(tileIndex);

    items.push({
      uid: member.uid,
      name: member.nickname,
      pawnId: progress.pawnId,
      role: member.role,
      isCurrentUser: false,
      shareBoardPosition: true,
      hasPublishedProgress: true,
      tileIndex,
      maxTiles:
        routeVersion === BOARD_ROUTE_VERSION_CLASSIC
          ? CLASSIC_BOARD_LENGTH
          : EXPEDITION_BOARD_LENGTH,
      lapsCompleted: progress.lapsCompleted,
      lapNumber: progress.lapsCompleted + 1,
      totalSteps: progress.totalSteps,
      routeVersion,
      territoryName: territory.name,
      progressPercent: getExplorerProgressPercent(tileIndex, routeVersion),
      updatedAt: progress.updatedAt,
      canLocateOnBoard: true,
    });
  }

  // Current user first for quick orientation, then stable non-competitive member order
  const memberOrder = new Map(members.map((m, idx) => [m.uid, idx]));
  items.sort((a, b) => {
    if (a.isCurrentUser !== b.isCurrentUser) return a.isCurrentUser ? -1 : 1;
    return (memberOrder.get(a.uid) ?? 99) - (memberOrder.get(b.uid) ?? 99);
  });

  return items;
}

/**
 * Formats an ISO timestamp into a friendly Portuguese relative sync label.
 */
export function formatRelativeClubSyncTime(
  iso: string | undefined,
  nowMs: number = Date.now()
): string {
  if (!iso) return 'Aguardando sincronização';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return 'Sincronizado recentemente';

  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 45) return 'agora mesmo';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'ontem';
  return `há ${diffDays} dias`;
}

// ============================================================================
// Offline / Reconnection Pending Queue (localStorage-backed, per uid + clubId)
// ============================================================================

export interface PendingClubProgressRecord {
  uid: string;
  clubId: string;
  snapshot: SharedProgressSnapshot;
  queuedAt: string;
}

function getPendingKey(uid: string, clubId: string): string {
  return `${PENDING_CLUB_PROGRESS_KEY_PREFIX}:${uid}:${clubId}`;
}

export function savePendingClubProgressSync(
  uid: string,
  clubId: string,
  snapshot: SharedProgressSnapshot,
  storage?: Pick<Storage, 'setItem'>
): void {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  try {
    const record: PendingClubProgressRecord = {
      uid,
      clubId,
      snapshot,
      queuedAt: new Date().toISOString(),
    };
    target.setItem(getPendingKey(uid, clubId), JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPendingClubProgressSync(
  uid: string,
  clubId: string,
  storage?: Pick<Storage, 'getItem'>
): PendingClubProgressRecord | null {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return null;
  try {
    const raw = target.getItem(getPendingKey(uid, clubId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingClubProgressRecord>;
    if (
      !parsed ||
      parsed.uid !== uid ||
      parsed.clubId !== clubId ||
      !parsed.snapshot
    ) {
      return null;
    }
    const routeVersion = sanitizeRouteVersion(parsed.snapshot.routeVersion);
    return {
      uid,
      clubId,
      queuedAt: typeof parsed.queuedAt === 'string' ? parsed.queuedAt : new Date().toISOString(),
      snapshot: {
        pawnId: sanitizePawnId(parsed.snapshot.pawnId),
        currentTile: clampTileForRoute(
          Number(parsed.snapshot.currentTile ?? 1),
          routeVersion
        ),
        lapsCompleted: clampNonNegativeInt(
          Number(parsed.snapshot.lapsCompleted ?? 0),
          500
        ),
        totalSteps: clampNonNegativeInt(
          Number(parsed.snapshot.totalSteps ?? 0),
          1_000_000
        ),
        routeVersion,
      },
    };
  } catch {
    return null;
  }
}

export function clearPendingClubProgressSync(
  uid: string,
  clubId: string,
  storage?: Pick<Storage, 'removeItem'>
): void {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  try {
    target.removeItem(getPendingKey(uid, clubId));
  } catch {
    // Ignore storage errors
  }
}
