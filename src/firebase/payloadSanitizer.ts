import {
  BOARD_ROUTE_VERSION_CLASSIC,
  BOARD_ROUTE_VERSION_EXPEDITION,
  CLASSIC_BOARD_LENGTH,
  EXPEDITION_BOARD_LENGTH,
  GAME_CONFIG,
} from '@/src/config/gameConfig';
import {
  CURRENT_SAVE_VERSION,
  migrateSaveData,
} from '@/src/engine/gameEngine';
import {
  isValidDateKey,
  isValidIanaTimeZone,
} from '@/src/engine/readingStreak';
import type {
  ActiveMission,
  AdventureLogEntry,
  BingoBoard,
  BingoCell,
  BoardState,
  Book,
  CloudAuthUser,
  DailyProgress,
  EpicMission,
  GameSaveData,
  PawnId,
  PersonalRewardRecord,
  PlayerProfile,
  RewardLedgerEntry,
  SpecialEventNotice,
  TrophyUnlock,
} from '@/src/types/game';

const VALID_PAWN_IDS: PawnId[] = ['owl', 'fox', 'cat', 'frog', 'wolf', 'turtle'];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function clampString(value: unknown, maxLen: number, fallback = ''): string {
  const s = typeof value === 'string' ? value : fallback;
  return s.slice(0, maxLen);
}

function clampNonEmptyString(
  value: unknown,
  maxLen: number,
  fallback: string
): string {
  const s = typeof value === 'string' ? value.trim() : '';
  return (s || fallback).slice(0, maxLen);
}

function clampInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function sanitizeGameSaveForCloud(
  rawSave: GameSaveData,
  userId: string
): GameSaveData {
  const normalized = migrateSaveData(rawSave, userId);

  const safePawn: PawnId = VALID_PAWN_IDS.includes(normalized.profile.pawnId)
    ? normalized.profile.pawnId
    : 'owl';

  const profile: PlayerProfile = {
    id: userId,
    name: clampString(normalized.profile.name.trim(), 80),
    readerTitle: clampString(
      normalized.profile.readerTitle.trim() || 'Viajante de Histórias',
      80
    ),
    pawnId: safePawn,
    soundEnabled: Boolean(normalized.profile.soundEnabled),
    demoSpeedTimer: Boolean(normalized.profile.demoSpeedTimer),
    dailyQuickMissionLimit: clampInt(
      normalized.profile.dailyQuickMissionLimit,
      GAME_CONFIG.minDailyQuickMissionLimit,
      GAME_CONFIG.maxDailyQuickMissionLimit,
      GAME_CONFIG.defaultDailyQuickMissionLimit
    ),
    createdAt: clampString(
      normalized.profile.createdAt,
      64,
      new Date().toISOString()
    ),
    updatedAt: clampString(
      normalized.profile.updatedAt,
      64,
      new Date().toISOString()
    ),
  };

  const pendingEvents: SpecialEventNotice[] = normalized.board.pendingEvents
    .slice(0, 20)
    .map((evt) => stripUndefinedDeep({ ...evt }));

  const board: BoardState = stripUndefinedDeep({
    currentTile: clampInt(normalized.board.currentTile, 1, EXPEDITION_BOARD_LENGTH, 1),
    previousTile: clampInt(normalized.board.previousTile, 1, EXPEDITION_BOARD_LENGTH, 1),
    totalSteps: clampInt(normalized.board.totalSteps, 0, 100000, 0),
    expeditionSteps: clampInt(
      normalized.board.expeditionSteps,
      0,
      EXPEDITION_BOARD_LENGTH,
      Math.max(0, clampInt(normalized.board.currentTile, 1, EXPEDITION_BOARD_LENGTH, 1) - 1)
    ),
    lapsCompleted: clampInt(normalized.board.lapsCompleted, 0, 2500, 0),
    routeVersion: BOARD_ROUTE_VERSION_EXPEDITION,
    boardLength: EXPEDITION_BOARD_LENGTH,
    completedTerritoriesThisLap: Array.from(
      new Set(
        (normalized.board.completedTerritoriesThisLap || [])
          .map((id) => clampInt(id, 1, 4, 1))
      )
    )
      .sort((a, b) => a - b)
      .slice(0, 4),
    legacyClassicLapsCompleted: clampInt(
      normalized.board.legacyClassicLapsCompleted,
      0,
      2500,
      0
    ),
    legacyClassicTileBeforeMigration:
      typeof normalized.board.legacyClassicTileBeforeMigration === 'number'
        ? clampInt(
            normalized.board.legacyClassicTileBeforeMigration,
            1,
            CLASSIC_BOARD_LENGTH,
            1
          )
        : null,
    migratedFromRouteVersion:
      normalized.board.migratedFromRouteVersion === BOARD_ROUTE_VERSION_CLASSIC
        ? BOARD_ROUTE_VERSION_CLASSIC
        : null,
    claimedTileEventsThisLap: normalized.board.claimedTileEventsThisLap
      .map((n) => clampInt(n, 1, EXPEDITION_BOARD_LENGTH, 1))
      .slice(0, EXPEDITION_BOARD_LENGTH),
    pendingEvents,
  });

  const dailyProgress: DailyProgress = {
    dateKey: clampString(normalized.dailyProgress.dateKey, 32),
    rewardedQuickMissionsCount: clampInt(
      normalized.dailyProgress.rewardedQuickMissionsCount,
      0,
      50,
      0
    ),
  };

  const sanitizeActiveMission = (m: ActiveMission): ActiveMission => {
    const isFree = m.mode === 'free_reading';
    const maxReward = isFree ? GAME_CONFIG.maxFreeReadingRewardSteps : 3;
    const rawIntegrity = m.sessionIntegrity;
    const sanitizedIntegrity = rawIntegrity
      ? stripUndefinedDeep({
          startedAtMs: clampInt(rawIntegrity.startedAtMs, 0, 9_999_999_999_999, 0),
          ...(typeof rawIntegrity.endedAtMs === 'number'
            ? {
                endedAtMs: clampInt(
                  rawIntegrity.endedAtMs,
                  0,
                  9_999_999_999_999,
                  0
                ),
              }
            : {}),
          lastCheckpointAtMs: clampInt(
            rawIntegrity.lastCheckpointAtMs,
            0,
            9_999_999_999_999,
            0
          ),
          effectiveElapsedMs: clampInt(
            rawIntegrity.effectiveElapsedMs,
            0,
            24 * 60 * 60 * 1000,
            0
          ),
          pauseCount: clampInt(rawIntegrity.pauseCount, 0, 500, 0),
          segments: Array.isArray(rawIntegrity.segments)
            ? rawIntegrity.segments.slice(-100).map((seg) => ({
                startedAtMs: clampInt(seg.startedAtMs, 0, 9_999_999_999_999, 0),
                endedAtMs: clampInt(seg.endedAtMs, 0, 9_999_999_999_999, 0),
                durationMs: clampInt(seg.durationMs, 0, 12 * 60 * 60 * 1000, 0),
              }))
            : [],
          clientClockDriftSuspected: Boolean(
            rawIntegrity.clientClockDriftSuspected
          ),
          clockDriftEvents: clampInt(rawIntegrity.clockDriftEvents, 0, 500, 0),
          validationSource:
            rawIntegrity.validationSource === 'server_verified'
              ? ('server_verified' as const)
              : ('client_local' as const),
        })
      : undefined;

    return stripUndefinedDeep({
      ...m,
      mode: isFree ? ('free_reading' as const) : ('roulette' as const),
      title: clampNonEmptyString(m.title, 120, isFree ? 'Leitura Livre' : 'Missão'),
      prompt: clampString(m.prompt, 400),
      durationMinutes: clampInt(m.durationMinutes, 0, 1440, 0),
      rewardSteps: clampInt(m.rewardSteps, 0, maxReward, 0),
      accumulatedElapsedMs: clampInt(
        m.accumulatedElapsedMs,
        0,
        24 * 60 * 60 * 1000,
        0
      ),
      ...(typeof m.achievedMilestoneMinutes === 'number'
        ? {
            achievedMilestoneMinutes: clampInt(
              m.achievedMilestoneMinutes,
              0,
              115,
              0
            ),
          }
        : {}),
      ...(Array.isArray(m.milestonesReached)
        ? {
            milestonesReached: m.milestonesReached
              .map((v) => clampInt(v, 10, 115, 10))
              .slice(0, 8),
          }
        : {}),
      completedTimeZone: isValidIanaTimeZone(m.completedTimeZone)
        ? clampString(m.completedTimeZone.trim(), 64)
        : undefined,
      completedDateKey: isValidDateKey(m.completedDateKey)
        ? m.completedDateKey
        : undefined,
      ...(sanitizedIntegrity ? { sessionIntegrity: sanitizedIntegrity } : {}),
    });
  };

  const activeMission: ActiveMission | null = normalized.activeMission
    ? sanitizeActiveMission(normalized.activeMission)
    : null;

  const missionHistory: ActiveMission[] = normalized.missionHistory
    .slice(0, 60)
    .map((m) => sanitizeActiveMission(m));

  const sanitizeBookForCloud = (b: Book): Book => {
    const safeTotalPages = clampInt(b.totalPages, 1, 10000, 150);
    const safeCurrentPage = clampInt(b.currentPage, 0, safeTotalPages, 0);
    const safeMaxPage = clampInt(
      b.maxPageReached ?? safeCurrentPage,
      safeCurrentPage,
      safeTotalPages,
      safeCurrentPage
    );
    const rawCover = typeof b.coverUrl === 'string' ? b.coverUrl.trim() : '';
    const safeCover = resolveOptionalPhotoUrl(rawCover) ?? null;
    const rawRating = b.rating;
    const safeRating =
      typeof rawRating === 'number' &&
      Number.isInteger(rawRating) &&
      rawRating >= 1 &&
      rawRating <= 5
        ? (rawRating as 1 | 2 | 3 | 4 | 5)
        : null;
    const safeStatus =
      b.status === 'reading' ||
      b.status === 'want_to_read' ||
      b.status === 'completed' ||
      b.status === 'paused'
        ? b.status
        : 'reading';

    return stripUndefinedDeep({
      ...b,
      id: clampNonEmptyString(b.id, 128, 'book_1'),
      title: clampNonEmptyString(b.title, 140, 'Livro sem título'),
      author: clampNonEmptyString(b.author, 100, 'Autor desconhecido'),
      genre: clampNonEmptyString(b.genre, 60, 'Literatura'),
      totalPages: safeTotalPages,
      currentPage: safeCurrentPage,
      maxPageReached: safeMaxPage,
      format: b.format === 'audiobook' ? ('audiobook' as const) : ('book' as const),
      status: safeStatus,
      personalReward: clampString(b.personalReward, 140),
      completionRewardClaimed: Boolean(b.completionRewardClaimed),
      epicRewardClaimed: Boolean(b.epicRewardClaimed),
      coverUrl: safeCover,
      rating: safeRating,
      sharedWithClub: Boolean(b.sharedWithClub),
      ...(b.historicalArchive ? { historicalArchive: true } : {}),
      createdAt: clampString(b.createdAt || new Date().toISOString(), 64),
      updatedAt: clampString(
        b.updatedAt || b.completedAt || b.startedAt || b.createdAt || new Date().toISOString(),
        64
      ),
      ...(b.startedAt ? { startedAt: clampString(b.startedAt, 64) } : {}),
      ...(b.completedAt ? { completedAt: clampString(b.completedAt, 64) } : {}),
      ...(b.epicMissionId ? { epicMissionId: clampString(b.epicMissionId, 128) } : {}),
    });
  };

  const books: Book[] = normalized.books
    .slice(0, 300)
    .map((b) => sanitizeBookForCloud(b));

  const epicMissions: EpicMission[] = normalized.epicMissions
    .slice(0, 150)
    .map((em) => stripUndefinedDeep({ ...em }));

  const safeCells: BingoCell[] = normalized.bingo.cells
    .slice(0, 16)
    .map((c) => stripUndefinedDeep({ ...c }));

  const bingo: BingoBoard = stripUndefinedDeep({
    id: clampNonEmptyString(normalized.bingo.id, 128, 'bingo_1'),
    roundNumber: clampInt(normalized.bingo.roundNumber, 1, 10000, 1),
    startedAt: clampString(
      normalized.bingo.startedAt || new Date().toISOString(),
      64
    ),
    cells: safeCells,
    completedLineIds: normalized.bingo.completedLineIds
      .map((id) => clampString(id, 64))
      .slice(0, 10),
    fullCardRewardClaimed: Boolean(normalized.bingo.fullCardRewardClaimed),
  });

  const usedBingoEventKeys = normalized.usedBingoEventKeys
    .map((k) => clampString(k, 200))
    .slice(0, 500);

  const unlockedTrophies: TrophyUnlock[] = normalized.unlockedTrophies
    .slice(0, 30)
    .map((t) => stripUndefinedDeep({ ...t }));

  const personalRewards: PersonalRewardRecord[] = normalized.personalRewards
    .slice(0, 300)
    .map((r) => stripUndefinedDeep({ ...r }));

  const journeyAchievements = normalized.journeyAchievements
    .slice(0, 600)
    .map((a) => stripUndefinedDeep({ ...a, playerId: userId }));

  const challengeTileDiscoveries = normalized.challengeTileDiscoveries
    .slice(0, 300)
    .map((d) => stripUndefinedDeep({ ...d, playerId: userId }));

  const pendingChallengeOffer = normalized.pendingChallengeOffer
    ? stripUndefinedDeep({
        discoveryId: clampNonEmptyString(
          normalized.pendingChallengeOffer.discoveryId,
          128,
          'disc_1'
        ),
        tileIndex: clampInt(
          normalized.pendingChallengeOffer.tileIndex,
          1,
          EXPEDITION_BOARD_LENGTH,
          3
        ),
        lapNumber: clampInt(
          normalized.pendingChallengeOffer.lapNumber,
          1,
          2501,
          1
        ),
        bingoBoardId: clampNonEmptyString(
          normalized.pendingChallengeOffer.bingoBoardId,
          128,
          bingo.id
        ),
        bingoRoundNumber: clampInt(
          normalized.pendingChallengeOffer.bingoRoundNumber,
          1,
          10000,
          bingo.roundNumber
        ),
        bingoCellId: clampNonEmptyString(
          normalized.pendingChallengeOffer.bingoCellId,
          128,
          'cell_1'
        ),
      })
    : null;

  const adventureLog: AdventureLogEntry[] = normalized.adventureLog
    .slice(0, 80)
    .map((entry) => stripUndefinedDeep({ ...entry }));

  const processedOperationIds = normalized.processedOperationIds
    .map((id) => clampString(id, 200))
    .slice(-5000);

  const rewardLedger: RewardLedgerEntry[] = normalized.rewardLedger
    .slice(0, 200)
    .map((r) => stripUndefinedDeep({ ...r }));

  return stripUndefinedDeep({
    version: CURRENT_SAVE_VERSION,
    onboarded: Boolean(normalized.onboarded),
    profile,
    board,
    dailyProgress,
    activeMission,
    missionHistory,
    books,
    epicMissions,
    bingo,
    usedBingoEventKeys,
    unlockedTrophies,
    personalRewards,
    journeyAchievements,
    challengeTileDiscoveries,
    pendingChallengeOffer,
    adventureLog,
    processedOperationIds,
    rewardLedger,
  });
}

export function resolveSafeDisplayName(
  user: Pick<CloudAuthUser, 'displayName'>,
  saveData: GameSaveData
): string {
  const candidate =
    saveData.profile.name.trim() ||
    user.displayName.trim() ||
    'Leitor Aventureiro';
  return candidate.slice(0, 80);
}

export function resolveOptionalPhotoUrl(
  photoURL: string | null | undefined
): string | undefined {
  const trimmed = (photoURL || '').trim();
  if (!trimmed || !trimmed.startsWith('https://') || trimmed.length < 10) {
    return undefined;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname) {
      return undefined;
    }
  } catch {
    return undefined;
  }
  return trimmed.slice(0, 500);
}

export function buildUserCloudPayload(params: {
  user: Pick<CloudAuthUser, 'uid' | 'displayName' | 'photoURL'>;
  saveData: GameSaveData;
  migratedFromLocal: boolean;
  revision?: number;
}) {
  const { user, saveData, migratedFromLocal, revision = 1 } = params;
  const sanitizedSave = sanitizeGameSaveForCloud(saveData, user.uid);
  const photoURL = resolveOptionalPhotoUrl(user.photoURL);
  const safeRevision = clampInt(revision, 1, 10_000_000, 1);

  return stripUndefinedDeep({
    uid: user.uid,
    displayName: resolveSafeDisplayName(user, sanitizedSave),
    ...(photoURL ? { photoURL } : {}),
    saveVersion: CURRENT_SAVE_VERSION,
    revision: safeRevision,
    migratedFromLocal: Boolean(migratedFromLocal),
    saveData: sanitizedSave,
  });
}

/**
 * Computes approximate UTF-8 JSON size in bytes of a sanitized cloud payload
 * to monitor headroom against Firestore's 1 MiB (1,048,576 bytes) document limit.
 */
export function estimateCloudPayloadBytes(payload: unknown): number {
  const serialized = JSON.stringify(payload);
  return new TextEncoder().encode(serialized).length;
}

