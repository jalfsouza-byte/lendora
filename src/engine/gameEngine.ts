import {
  BINGO_PROMPT_CATALOG,
  BOARD_ROUTE_VERSION_CLASSIC,
  BOARD_ROUTE_VERSION_EXPEDITION,
  BOARD_TERRITORIES,
  BOARD_TILES,
  CHALLENGE_TILE_INDEX_SET,
  CLASSIC_BOARD_LENGTH,
  EPIC_MISSION_TEMPLATES,
  EXPEDITION_BOARD_LENGTH,
  FREE_READING_MILESTONES,
  GAME_CONFIG,
  LEGACY_RELIC_TILE_MAP,
  MAX_FREE_READING_SEGMENT_MS,
  MAX_FREE_READING_TOTAL_MS,
  MIN_VALID_READING_MINUTES,
  QUICK_MISSION_TEMPLATES,
  RELIC_TILE_MAP,
  SPECIAL_EVENT_TILE_INDICES,
  TERRITORY_MILESTONES,
  TROPHY_CATALOG,
  getBoardTileByIndex,
} from '@/src/config/gameConfig';
import type {
  ActiveMission,
  AdventureLogEntry,
  BingoAutoRule,
  BingoBoard,
  BingoCell,
  BingoCellCategory,
  BoardState,
  Book,
  BookCompletionCelebration,
  BookFormat,
  BookRating,
  BookStatus,
  ChallengeTileDiscovery,
  DailyProgress,
  EpicMission,
  EpicMode,
  EpicValidationInput,
  EpicWorkflowState,
  GameSaveData,
  JourneyAchievementRecord,
  MissionCategory,
  MissionCompletionReceipt,
  MissionDuration,
  PawnId,
  PendingChallengeOffer,
  PersonalRewardRecord,
  ReadingSessionIntegrity,
  ReadingSessionSegment,
  RewardLedgerEntry,
  RewardSource,
  SpecialEventNotice,
  TrophyUnlock,
} from '@/src/types/game';
import {
  detectDeviceIanaTimeZone,
  formatDateKeyInTimeZone,
  isValidIanaTimeZone,
} from '@/src/engine/readingStreak';

export const CURRENT_SAVE_VERSION = 6;

export function upsertJourneyAchievement(
  list: JourneyAchievementRecord[],
  record: JourneyAchievementRecord
): JourneyAchievementRecord[] {
  if (list.some((item) => item.id === record.id)) {
    return list;
  }
  return [record, ...list].slice(0, 600);
}

function getBingoCategoryConditionLabel(category?: BingoCellCategory): string {
  switch (category) {
    case 'session':
      return 'Desafio de Sessão do Bingo';
    case 'book':
      return 'Desafio de Livro do Bingo';
    default:
      return 'Desafio Literário do Bingo';
  }
}

export function isReadingModeLocked(state: GameSaveData): boolean {
  return Boolean(state.activeMission && state.activeMission.status === 'running');
}

function findEpicTemplateMeta(epic: Partial<EpicMission>) {
  return (
    EPIC_MISSION_TEMPLATES.find(
      (t) =>
        (epic.templateKey && t.templateKey === epic.templateKey) ||
        t.title === epic.title
    ) ?? null
  );
}

export function getLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

export function normalizeDailyProgress(progress: DailyProgress): DailyProgress {
  const today = getLocalDateKey();
  if (!progress || progress.dateKey !== today) {
    return {
      dateKey: today,
      rewardedQuickMissionsCount: 0,
    };
  }
  return {
    dateKey: progress.dateKey,
    rewardedQuickMissionsCount: Math.max(
      0,
      Number(progress.rewardedQuickMissionsCount) || 0
    ),
  };
}

const VALID_BINGO_AUTO_RULES = new Set<BingoAutoRule>([
  'session_10min',
  'session_25min',
  'session_40min',
  'session_free_reading',
  'session_roulette',
  'session_exploration',
  'session_two_same_day',
  'session_two_days',
  'session_three_days',
  'session_total_60min',
  'session_with_book',
  'pages_20',
  'book_start',
  'book_progress_update',
  'book_quarter',
  'book_half',
  'book_three_quarters',
  'book_finish',
  'book_rate',
  'book_add_library',
  'book_two_sessions_same_book',
]);

function isValidBingoAutoRule(rule: unknown): rule is BingoAutoRule {
  return typeof rule === 'string' && VALID_BINGO_AUTO_RULES.has(rule as BingoAutoRule);
}

function deterministicSeedHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function findBingoPromptMeta(prompt: string) {
  return BINGO_PROMPT_CATALOG.find((item) => item.prompt === prompt);
}

function findBingoPromptMetaByRule(autoRule?: BingoAutoRule) {
  if (!autoRule) return undefined;
  return BINGO_PROMPT_CATALOG.find((item) => item.autoRule === autoRule);
}

/**
 * Deterministic, idempotent migration for legacy Bingo boards containing purely
 * manual / non-auto-verifiable cells:
 * - Already marked or rewardClaimed cells are preserved verbatim (including legacy prompt & rewards).
 * - Already eligible cells are preserved verbatim so the player can still stamp earned seals.
 * - Valid auto-verifiable pending cells are preserved verbatim.
 * - ONLY pending (!marked && !rewardClaimed && !eligible) manual/unverifiable cells are
 *   replaced in-place (preserving cell.id, row, col so Challenge Tile links remain valid)
 *   with unused auto-verifiable challenges derived deterministically from board.id + roundNumber.
 * - Running repeatedly produces byte-for-byte identical output and ZERO retroactive rewards.
 */
export function migrateLegacyManualBingoCells(board: BingoBoard): BingoBoard {
  if (!board || !Array.isArray(board.cells) || board.cells.length !== 16) {
    return board;
  }

  const normalizedCells = board.cells.map((cell) => {
    const meta =
      findBingoPromptMetaByRule(cell.autoRule) ||
      findBingoPromptMeta(cell.prompt);
    const resolvedAutoRule = isValidBingoAutoRule(cell.autoRule)
      ? cell.autoRule
      : meta?.autoRule;
    const resolvedAutoVerifiable =
      cell.marked || cell.rewardClaimed
        ? Boolean(cell.autoVerifiable ?? meta?.autoVerifiable ?? false)
        : Boolean(
            (cell.autoVerifiable ?? meta?.autoVerifiable ?? false) &&
              resolvedAutoRule
          );
    const nextCell: BingoCell = {
      ...cell,
      category: cell.category ?? meta?.category ?? 'manual',
      autoVerifiable: resolvedAutoVerifiable,
      eligible: Boolean(cell.eligible && !cell.marked),
    };
    if (resolvedAutoRule !== undefined) {
      nextCell.autoRule = resolvedAutoRule;
    } else {
      delete nextCell.autoRule;
    }
    return nextCell;
  });

  const needsReplacement = (cell: BingoCell): boolean => {
    if (cell.marked || cell.rewardClaimed || cell.eligible) return false;
    return !(cell.autoVerifiable && isValidBingoAutoRule(cell.autoRule));
  };

  if (!normalizedCells.some(needsReplacement)) {
    return {
      ...board,
      cells: normalizedCells,
    };
  }

  const usedRules = new Set<string>();
  const usedPrompts = new Set<string>();
  let sessionCount = 0;
  let bookCount = 0;

  for (const cell of normalizedCells) {
    if (!needsReplacement(cell)) {
      if (cell.autoRule) usedRules.add(cell.autoRule);
      usedPrompts.add(cell.prompt);
      if (cell.category === 'session') sessionCount += 1;
      if (cell.category === 'book') bookCount += 1;
    }
  }

  const seedBase = `${board.id || 'bingo'}:${board.roundNumber || 1}`;
  const orderedCatalog = [...BINGO_PROMPT_CATALOG].sort((a, b) => {
    const hashA = deterministicSeedHash(`${seedBase}:${a.autoRule || a.prompt}`);
    const hashB = deterministicSeedHash(`${seedBase}:${b.autoRule || b.prompt}`);
    if (hashA !== hashB) return hashA - hashB;
    return (a.autoRule || a.prompt).localeCompare(b.autoRule || b.prompt);
  });

  const migratedCells = normalizedCells.map((cell) => {
    if (!needsReplacement(cell)) {
      return cell;
    }

    const preferredCategory: 'session' | 'book' =
      sessionCount <= bookCount ? 'session' : 'book';

    const replacement =
      orderedCatalog.find(
        (cand) =>
          cand.category === preferredCategory &&
          cand.autoRule &&
          !usedRules.has(cand.autoRule) &&
          !usedPrompts.has(cand.prompt)
      ) ||
      orderedCatalog.find(
        (cand) =>
          cand.autoRule &&
          !usedRules.has(cand.autoRule) &&
          !usedPrompts.has(cand.prompt)
      ) ||
      orderedCatalog[0];

    if (!replacement) {
      return cell;
    }

    if (replacement.autoRule) usedRules.add(replacement.autoRule);
    usedPrompts.add(replacement.prompt);
    if (replacement.category === 'session') sessionCount += 1;
    if (replacement.category === 'book') bookCount += 1;

    const replaced: BingoCell = {
      id: cell.id,
      row: cell.row,
      col: cell.col,
      prompt: replacement.prompt,
      category: replacement.category,
      autoVerifiable: true,
      autoRule: replacement.autoRule,
      eligible: false,
      marked: false,
      rewardClaimed: false,
    };
    return replaced;
  });

  return {
    ...board,
    cells: migratedCells,
  };
}

export function createBingoBoard(roundNumber = 1): BingoBoard {
  const sessionPool = BINGO_PROMPT_CATALOG.filter(
    (p) => p.category === 'session' && p.autoVerifiable && p.autoRule
  ).sort(() => Math.random() - 0.5);
  const bookPool = BINGO_PROMPT_CATALOG.filter(
    (p) => p.category === 'book' && p.autoVerifiable && p.autoRule
  ).sort(() => Math.random() - 0.5);

  // Balanced 16-cell draw: 8 automatic reading-session + 8 automatic book/progress challenges
  const picked = [...sessionPool.slice(0, 8), ...bookPool.slice(0, 8)];
  const usedPrompts = new Set(picked.map((p) => p.prompt));
  const remaining = BINGO_PROMPT_CATALOG.filter(
    (p) => p.autoVerifiable && p.autoRule && !usedPrompts.has(p.prompt)
  ).sort(() => Math.random() - 0.5);
  while (picked.length < 16 && remaining.length > 0) {
    picked.push(remaining.shift()!);
  }

  const selected = picked.slice(0, 16).sort(() => Math.random() - 0.5);
  const cells: BingoCell[] = selected.map((def, index) => ({
    id: generateId('bingo_cell'),
    row: Math.floor(index / 4),
    col: index % 4,
    prompt: def.prompt,
    category: def.category,
    autoVerifiable: true,
    autoRule: def.autoRule,
    eligible: false,
    marked: false,
    rewardClaimed: false,
  }));

  return {
    id: generateId('bingo'),
    roundNumber,
    startedAt: new Date().toISOString(),
    cells,
    completedLineIds: [],
    fullCardRewardClaimed: false,
  };
}

export function createDefaultSaveData(playerId = 'local_reader'): GameSaveData {
  const now = new Date().toISOString();
  return {
    version: CURRENT_SAVE_VERSION,
    onboarded: false,
    profile: {
      id: playerId,
      name: '',
      readerTitle: 'Viajante de Histórias',
      pawnId: 'owl',
      soundEnabled: true,
      demoSpeedTimer: false,
      dailyQuickMissionLimit: GAME_CONFIG.defaultDailyQuickMissionLimit,
      createdAt: now,
      updatedAt: now,
    },
    board: {
      currentTile: 1,
      previousTile: 1,
      totalSteps: 0,
      expeditionSteps: 0,
      lapsCompleted: 0,
      routeVersion: BOARD_ROUTE_VERSION_EXPEDITION,
      boardLength: EXPEDITION_BOARD_LENGTH,
      completedTerritoriesThisLap: [],
      legacyClassicLapsCompleted: 0,
      legacyClassicTileBeforeMigration: null,
      migratedFromRouteVersion: null,
      claimedTileEventsThisLap: [1],
      pendingEvents: [],
    },
    dailyProgress: {
      dateKey: getLocalDateKey(),
      rewardedQuickMissionsCount: 0,
    },
    activeMission: null,
    missionHistory: [],
    books: [],
    epicMissions: [],
    bingo: createBingoBoard(1),
    usedBingoEventKeys: [],
    unlockedTrophies: [],
    personalRewards: [],
    journeyAchievements: [],
    challengeTileDiscoveries: [],
    pendingChallengeOffer: null,
    adventureLog: [],
    processedOperationIds: [],
    rewardLedger: [],
  };
}

export function migrateSaveData(
  raw: Partial<GameSaveData>,
  fallbackPlayerId = 'local_reader'
): GameSaveData {
  const fallback = createDefaultSaveData(raw.profile?.id || fallbackPlayerId);
  const rawBoard = (raw.board || {}) as Partial<BoardState>;

  // Migrate legacy single pendingEvent -> pendingEvents queue without dropping it
  const migratedEvents: SpecialEventNotice[] = Array.isArray(
    rawBoard.pendingEvents
  )
    ? rawBoard.pendingEvents
    : rawBoard.pendingEvent
    ? [rawBoard.pendingEvent]
    : [];

  const demoMode = Boolean(raw.profile?.demoSpeedTimer);
  let activeMission: ActiveMission | null = raw.activeMission ?? null;
  if (activeMission && activeMission.targetDurationMs === undefined) {
    activeMission = {
      ...activeMission,
      targetDurationMs: demoMode
        ? activeMission.durationMinutes * 1000
        : activeMission.durationMinutes * 60 * 1000,
      isDemoMode: activeMission.isDemoMode ?? demoMode,
    };
  }

  const migratedBooks: Book[] = Array.isArray(raw.books)
    ? raw.books.map((b) => {
        const normalizedCover = validateBookCoverUrl(b.coverUrl).normalized;
        const normalizedRating = normalizeBookRating(b.rating);
        return {
          ...b,
          format: b.format === 'audiobook' ? 'audiobook' : 'book',
          maxPageReached: Math.max(
            Number(b.currentPage) || 0,
            Number(b.maxPageReached) || 0
          ),
          coverUrl: normalizedCover,
          rating: normalizedRating,
          sharedWithClub: Boolean(b.sharedWithClub),
          ...(b.historicalArchive ? { historicalArchive: true } : {}),
          updatedAt:
            b.updatedAt || b.completedAt || b.startedAt || b.createdAt || new Date().toISOString(),
        };
      })
    : [];

  const migrationTimestamp = new Date().toISOString();
  const migratedBingo: BingoBoard =
    raw.bingo && Array.isArray(raw.bingo.cells) && raw.bingo.cells.length === 16
      ? migrateLegacyManualBingoCells({
          ...raw.bingo,
          startedAt: raw.bingo.startedAt || migrationTimestamp,
          completedLineIds: Array.isArray(raw.bingo.completedLineIds)
            ? raw.bingo.completedLineIds
            : [],
          fullCardRewardClaimed: Boolean(raw.bingo.fullCardRewardClaimed),
        })
      : fallback.bingo;

  const migratedEpics: EpicMission[] = Array.isArray(raw.epicMissions)
    ? raw.epicMissions.map((em) => {
        const meta = findEpicTemplateMeta(em);
        const validationType = em.validationType ?? meta?.validationType ?? 'subjective';
        const requiresBookCompletion =
          em.requiresBookCompletion ??
          meta?.requiresBookCompletion ??
          em.mode === 'next_book';
        const objectiveRule = em.objectiveRule ?? meta?.objectiveRule;
        const justificationPrompt =
          em.justificationPrompt ?? meta?.justificationPrompt;
        const templateKey = em.templateKey ?? meta?.templateKey;

        if (em.status === 'completed') {
          // Preserve legacy completed epics and historical rewards untouched
          return {
            ...em,
            templateKey,
            validationType,
            requiresBookCompletion,
            objectiveRule,
            justificationPrompt,
            workflowState: 'completed',
            validationConfirmed: em.validationConfirmed ?? true,
          };
        }
        if (em.status === 'discarded') {
          return {
            ...em,
            templateKey,
            validationType,
            requiresBookCompletion,
            objectiveRule,
            justificationPrompt,
            workflowState: 'cancelled',
          };
        }

        // Active legacy epic -> preserve linkage and assign logical workflow state
        const normalizedWorkflow: EpicWorkflowState = em.workflowState
          ? em.workflowState
          : em.bookId
          ? 'in_progress'
          : 'accepted';

        return {
          ...em,
          templateKey,
          validationType,
          requiresBookCompletion,
          objectiveRule,
          justificationPrompt,
          baselineBookPage: em.baselineBookPage ?? 0,
          workflowState: normalizedWorkflow,
        };
      })
    : [];

  const rawLog = Array.isArray(raw.adventureLog) ? raw.adventureLog : [];
  const seenLogIds = new Set<string>();
  const dedupedLog: AdventureLogEntry[] = [];
  for (const entry of rawLog) {
    if (entry && entry.id && !seenLogIds.has(entry.id)) {
      seenLogIds.add(entry.id);
      dedupedLog.push(entry);
    }
  }

  const resolvedPlayerId = raw.profile?.id || fallbackPlayerId;
  const migratedUnlockedTrophies: TrophyUnlock[] = Array.isArray(
    raw.unlockedTrophies
  )
    ? raw.unlockedTrophies
    : [];
  const migratedPersonalRewards: PersonalRewardRecord[] = Array.isArray(
    raw.personalRewards
  )
    ? raw.personalRewards.map((r) => ({
        ...r,
        isPrivate: r.isPrivate ?? true,
      }))
    : [];

  const rawVersion = typeof raw.version === 'number' ? raw.version : 1;
  const isAlreadyExpedition160 =
    rawBoard.routeVersion === BOARD_ROUTE_VERSION_EXPEDITION &&
    rawVersion >= 6;
  const isMigratingFromClassic40 = !isAlreadyExpedition160;

  // Deduplicate existing journey achievements safely and preserve classic_40 provenance on v1-v5 -> v6 migration
  let migratedAchievements: JourneyAchievementRecord[] = [];
  if (Array.isArray(raw.journeyAchievements)) {
    const seenAch = new Set<string>();
    for (const ach of raw.journeyAchievements) {
      if (ach && ach.id && !seenAch.has(ach.id)) {
        seenAch.add(ach.id);
        const resolvedRouteVersion =
          ach.routeVersion ??
          (isMigratingFromClassic40
            ? BOARD_ROUTE_VERSION_CLASSIC
            : BOARD_ROUTE_VERSION_EXPEDITION);

        let nextTileIndex: number | null =
          typeof ach.tileIndex === 'number' &&
          ach.tileIndex >= 1 &&
          ach.tileIndex <= EXPEDITION_BOARD_LENGTH
            ? ach.tileIndex
            : null;
        let nextLegacyTileIndex: number | null | undefined = ach.legacyTileIndex;

        if (isMigratingFromClassic40) {
          if (ach.kind === 'relic' && RELIC_TILE_MAP[ach.sourceId] !== undefined) {
            nextLegacyTileIndex =
              ach.legacyTileIndex ??
              (typeof ach.tileIndex === 'number'
                ? ach.tileIndex
                : LEGACY_RELIC_TILE_MAP[ach.sourceId] ?? null);
            nextTileIndex = RELIC_TILE_MAP[ach.sourceId];
          } else if (nextLegacyTileIndex === undefined && nextTileIndex !== null) {
            nextLegacyTileIndex = nextTileIndex;
          }
        }

        migratedAchievements.push({
          ...ach,
          playerId: ach.playerId || resolvedPlayerId,
          tileIndex: nextTileIndex,
          lapNumber:
            typeof ach.lapNumber === 'number' && ach.lapNumber >= 1
              ? ach.lapNumber
              : null,
          routeVersion: resolvedRouteVersion,
          ...(nextLegacyTileIndex !== undefined
            ? { legacyTileIndex: nextLegacyTileIndex }
            : {}),
        });
      }
    }
  }

  // Non-destructive legacy backfill (v1-v5 -> v6):
  // - Relics stay permanently unlocked and anchored to their canonical 160-tile landmarks (30, 90, 150)
  //   while retaining their classic 40-tile provenance when migrated from v1-v5.
  // - Non-relic trophies & personal rewards NEVER fabricate historical tile positions (tileIndex: null).
  for (const t of migratedUnlockedTrophies) {
    const def = TROPHY_CATALOG.find((item) => item.id === t.trophyId);
    if (!def) continue;
    const relicTile = RELIC_TILE_MAP[t.trophyId];
    if (relicTile !== undefined) {
      migratedAchievements = upsertJourneyAchievement(migratedAchievements, {
        id: `ach:relic:${t.trophyId}`,
        playerId: resolvedPlayerId,
        kind: 'relic',
        sourceId: t.trophyId,
        title: def.title,
        description: def.description,
        tileIndex: relicTile,
        lapNumber: null,
        unlockedAt: t.unlockedAt || migrationTimestamp,
        routeVersion: isMigratingFromClassic40
          ? BOARD_ROUTE_VERSION_CLASSIC
          : BOARD_ROUTE_VERSION_EXPEDITION,
        ...(isMigratingFromClassic40
          ? { legacyTileIndex: LEGACY_RELIC_TILE_MAP[t.trophyId] ?? null }
          : {}),
        conditionLabel: `Relíquia da Casa ${relicTile}`,
        visualVariant: t.trophyId,
      });
    } else {
      migratedAchievements = upsertJourneyAchievement(migratedAchievements, {
        id: `ach:trophy:${t.trophyId}`,
        playerId: resolvedPlayerId,
        kind: 'trophy',
        sourceId: t.trophyId,
        title: def.title,
        description: def.description,
        tileIndex: null,
        lapNumber: null,
        unlockedAt: t.unlockedAt || migrationTimestamp,
        routeVersion: isMigratingFromClassic40
          ? BOARD_ROUTE_VERSION_CLASSIC
          : BOARD_ROUTE_VERSION_EXPEDITION,
        conditionLabel: def.description,
        visualVariant: def.iconKind,
      });
    }
  }

  for (const pr of migratedPersonalRewards) {
    if (!pr.unlocked) continue;
    migratedAchievements = upsertJourneyAchievement(migratedAchievements, {
      id: `ach:personal_reward:${pr.id}`,
      playerId: resolvedPlayerId,
      kind: 'personal_reward',
      sourceId: pr.id,
      title: pr.title,
      description: pr.bookTitle
        ? `Recompensa pessoal desbloqueada ao concluir "${pr.bookTitle}".`
        : 'Recompensa pessoal da sua aventura literária.',
      tileIndex: null,
      lapNumber: null,
      unlockedAt: pr.unlockedAt || migrationTimestamp,
      routeVersion: isMigratingFromClassic40
        ? BOARD_ROUTE_VERSION_CLASSIC
        : BOARD_ROUTE_VERSION_EXPEDITION,
      isPrivate: pr.isPrivate ?? true,
      bookId: pr.bookId,
      bookTitle: pr.bookTitle,
      conditionLabel: pr.bookTitle
        ? `Conclusão de "${pr.bookTitle}"`
        : 'Recompensa pessoal',
    });
  }

  const migratedDiscoveries: ChallengeTileDiscovery[] = [];
  if (Array.isArray(raw.challengeTileDiscoveries)) {
    const seenDisc = new Set<string>();
    for (const d of raw.challengeTileDiscoveries) {
      if (d && d.id && !seenDisc.has(d.id)) {
        seenDisc.add(d.id);
        migratedDiscoveries.push({
          ...d,
          playerId: d.playerId || resolvedPlayerId,
        });
      }
    }
  }

  // Keep pendingChallengeOffer only if its tileIndex is a valid challenge tile on the 160-tile board
  const migratedPendingOffer: PendingChallengeOffer | null =
    raw.pendingChallengeOffer &&
    typeof raw.pendingChallengeOffer.tileIndex === 'number' &&
    typeof raw.pendingChallengeOffer.bingoCellId === 'string' &&
    CHALLENGE_TILE_INDEX_SET.has(raw.pendingChallengeOffer.tileIndex)
      ? raw.pendingChallengeOffer
      : null;

  // Deterministic, non-destructive, idempotent BoardState migration (classic_40 -> expedition_160)
  const safeTotalSteps = Math.max(0, Number(rawBoard.totalSteps) || 0);
  const safeLapsCompleted = Math.max(0, Number(rawBoard.lapsCompleted) || 0);

  let migratedBoard: BoardState;
  if (isMigratingFromClassic40) {
    // Policy: preserve exact 1..40 position inside Territory 1 (Bosques da Manhã, tiles 1..40).
    // Never award artificial bonus steps, never re-trigger already-passed events, and never regress lapsCompleted.
    const legacyTile = Math.min(
      CLASSIC_BOARD_LENGTH,
      Math.max(1, Math.round(Number(rawBoard.currentTile) || 1))
    );
    const legacyPrevTile = Math.min(
      CLASSIC_BOARD_LENGTH,
      Math.max(1, Math.round(Number(rawBoard.previousTile) || legacyTile))
    );
    const preClaimed = new Set<number>([1]);
    for (const specialIdx of SPECIAL_EVENT_TILE_INDICES) {
      if (specialIdx <= legacyTile) {
        preClaimed.add(specialIdx);
      }
    }
    if (legacyTile >= CLASSIC_BOARD_LENGTH) {
      preClaimed.add(40);
    }

    const hasLegacyProgress =
      safeTotalSteps > 0 ||
      safeLapsCompleted > 0 ||
      legacyTile > 1 ||
      migratedBooks.length > 0 ||
      migratedUnlockedTrophies.length > 0;

    migratedBoard = {
      currentTile: legacyTile,
      previousTile: legacyPrevTile,
      totalSteps: safeTotalSteps,
      expeditionSteps: Math.max(0, legacyTile - 1),
      lapsCompleted: safeLapsCompleted,
      routeVersion: BOARD_ROUTE_VERSION_EXPEDITION,
      boardLength: EXPEDITION_BOARD_LENGTH,
      completedTerritoriesThisLap: legacyTile >= CLASSIC_BOARD_LENGTH ? [1] : [],
      legacyClassicLapsCompleted: safeLapsCompleted,
      legacyClassicTileBeforeMigration: hasLegacyProgress ? legacyTile : null,
      migratedFromRouteVersion: hasLegacyProgress
        ? BOARD_ROUTE_VERSION_CLASSIC
        : null,
      claimedTileEventsThisLap: Array.from(preClaimed).sort((a, b) => a - b),
      pendingEvents: migratedEvents,
    };
  } else {
    const safeCurrentTile = Math.min(
      EXPEDITION_BOARD_LENGTH,
      Math.max(1, Math.round(Number(rawBoard.currentTile) || 1))
    );
    const safePreviousTile = Math.min(
      EXPEDITION_BOARD_LENGTH,
      Math.max(1, Math.round(Number(rawBoard.previousTile) || safeCurrentTile))
    );
    const safeExpeditionSteps =
      typeof rawBoard.expeditionSteps === 'number' &&
      Number.isFinite(rawBoard.expeditionSteps)
        ? Math.min(
            EXPEDITION_BOARD_LENGTH,
            Math.max(0, Math.round(rawBoard.expeditionSteps))
          )
        : Math.max(0, safeCurrentTile - 1);
    const safeCompletedTerritories = Array.isArray(
      rawBoard.completedTerritoriesThisLap
    )
      ? Array.from(
          new Set(
            rawBoard.completedTerritoriesThisLap
              .map((id) => Math.round(Number(id)))
              .filter((id) => id >= 1 && id <= 4)
          )
        ).sort((a, b) => a - b)
      : [];
    const safeClaimed = Array.isArray(rawBoard.claimedTileEventsThisLap)
      ? Array.from(
          new Set(
            rawBoard.claimedTileEventsThisLap
              .map((n) => Math.round(Number(n)))
              .filter((n) => n >= 1 && n <= EXPEDITION_BOARD_LENGTH)
          )
        )
      : [1];

    migratedBoard = {
      currentTile: safeCurrentTile,
      previousTile: safePreviousTile,
      totalSteps: safeTotalSteps,
      expeditionSteps: safeExpeditionSteps,
      lapsCompleted: safeLapsCompleted,
      routeVersion: BOARD_ROUTE_VERSION_EXPEDITION,
      boardLength: EXPEDITION_BOARD_LENGTH,
      completedTerritoriesThisLap: safeCompletedTerritories,
      legacyClassicLapsCompleted: Math.max(
        0,
        Math.round(Number(rawBoard.legacyClassicLapsCompleted) || 0)
      ),
      legacyClassicTileBeforeMigration:
        typeof rawBoard.legacyClassicTileBeforeMigration === 'number' &&
        rawBoard.legacyClassicTileBeforeMigration >= 1 &&
        rawBoard.legacyClassicTileBeforeMigration <= CLASSIC_BOARD_LENGTH
          ? Math.round(rawBoard.legacyClassicTileBeforeMigration)
          : null,
      migratedFromRouteVersion:
        rawBoard.migratedFromRouteVersion === BOARD_ROUTE_VERSION_CLASSIC
          ? BOARD_ROUTE_VERSION_CLASSIC
          : null,
      claimedTileEventsThisLap: safeClaimed.length > 0 ? safeClaimed : [1],
      pendingEvents: migratedEvents,
    };
  }

  const migratedState: GameSaveData = {
    ...fallback,
    ...raw,
    version: CURRENT_SAVE_VERSION,
    onboarded: Boolean(raw.onboarded),
    profile: {
      ...fallback.profile,
      ...(raw.profile || {}),
      id: resolvedPlayerId,
      dailyQuickMissionLimit: Math.min(
        GAME_CONFIG.maxDailyQuickMissionLimit,
        Math.max(
          GAME_CONFIG.minDailyQuickMissionLimit,
          Number(raw.profile?.dailyQuickMissionLimit) ||
            GAME_CONFIG.defaultDailyQuickMissionLimit
        )
      ),
    },
    board: migratedBoard,
    dailyProgress: normalizeDailyProgress(
      raw.dailyProgress || fallback.dailyProgress
    ),
    activeMission,
    missionHistory: Array.isArray(raw.missionHistory) ? raw.missionHistory : [],
    books: migratedBooks,
    epicMissions: migratedEpics,
    bingo: migratedBingo,
    usedBingoEventKeys: Array.isArray(raw.usedBingoEventKeys)
      ? raw.usedBingoEventKeys
      : [],
    unlockedTrophies: migratedUnlockedTrophies,
    personalRewards: migratedPersonalRewards,
    journeyAchievements: migratedAchievements,
    challengeTileDiscoveries: migratedDiscoveries,
    pendingChallengeOffer: migratedPendingOffer,
    adventureLog: dedupedLog,
    processedOperationIds: Array.isArray(raw.processedOperationIds)
      ? raw.processedOperationIds
      : [],
    rewardLedger: Array.isArray(raw.rewardLedger) ? raw.rewardLedger : [],
  };

  return syncEpicWorkflowStates(migratedState);
}

function appendLog(
  log: AdventureLogEntry[],
  entry: Omit<AdventureLogEntry, 'id' | 'timestamp'>
): AdventureLogEntry[] {
  const next: AdventureLogEntry = {
    id: generateId('log'),
    timestamp: new Date().toISOString(),
    ...entry,
  };
  return [next, ...log].slice(0, 80);
}

function addTrophyIfMissing(
  unlocked: TrophyUnlock[],
  trophyId: string
): { list: TrophyUnlock[]; newlyUnlocked: string[] } {
  if (unlocked.some((t) => t.trophyId === trophyId)) {
    return { list: unlocked, newlyUnlocked: [] };
  }
  return {
    list: [...unlocked, { trophyId, unlockedAt: new Date().toISOString() }],
    newlyUnlocked: [trophyId],
  };
}

export function evaluateTrophies(state: GameSaveData): GameSaveData {
  let unlocked = [...state.unlockedTrophies];
  let log = [...state.adventureLog];
  let achievements = [...(state.journeyAchievements || [])];
  const newlyAdded: string[] = [];

  const check = (condition: boolean, trophyId: string) => {
    if (!condition) return;
    const res = addTrophyIfMissing(unlocked, trophyId);
    unlocked = res.list;
    if (res.newlyUnlocked.length > 0) {
      newlyAdded.push(trophyId);
    }
  };

  check(state.board.totalSteps > 0, 'first_steps');

  // Only real (non-demo, non-abandoned, non-early-empty) missions count for mission trophies
  const validRealMissions = state.missionHistory.filter(
    (m) =>
      m.status === 'completed' &&
      !m.isDemoMode &&
      !m.endedEarlyWithoutReward
  );
  check(validRealMissions.length >= 1, 'first_mission');

  const today = getLocalDateKey();
  const completedRewardedToday = validRealMissions.filter(
    (m) => m.isRewardedDaily && m.completedAt?.startsWith(today)
  ).length;
  check(
    completedRewardedToday >= 2 ||
      state.dailyProgress.rewardedQuickMissionsCount >= 2,
    'daily_duo'
  );

  const completedCats = new Set(validRealMissions.map((m) => m.category));
  check(
    completedCats.has('free_reading') &&
      completedCats.has('focus_challenge') &&
      completedCats.has('literary_exploration'),
    'three_categories'
  );

  check(
    state.books.some((b) => b.status === 'completed' && !b.historicalArchive),
    'first_book'
  );
  check(
    state.epicMissions.some((e) => e.status === 'completed'),
    'epic_hero'
  );
  check(state.bingo.completedLineIds.length >= 1, 'bingo_line');
  check(state.bingo.fullCardRewardClaimed, 'bingo_master');
  check(state.board.lapsCompleted >= 1, 'lap_champion');

  const nowIso = new Date().toISOString();
  for (const trophyId of newlyAdded) {
    const def = TROPHY_CATALOG.find((t) => t.id === trophyId);
    if (def) {
      const tileIndex =
        trophyId === 'lap_champion'
          ? EXPEDITION_BOARD_LENGTH
          : state.board.currentTile;
      const lapNumber =
        trophyId === 'lap_champion'
          ? Math.max(1, state.board.lapsCompleted)
          : state.board.lapsCompleted + 1;
      const achId = `ach:trophy:${trophyId}`;
      achievements = upsertJourneyAchievement(achievements, {
        id: achId,
        playerId: state.profile.id,
        kind: 'trophy',
        sourceId: trophyId,
        title: def.title,
        description: def.description,
        tileIndex,
        lapNumber,
        unlockedAt: nowIso,
        routeVersion: BOARD_ROUTE_VERSION_EXPEDITION,
        conditionLabel: def.description,
        visualVariant: def.iconKind,
      });
      log = appendLog(log, {
        kind: 'trophy',
        title: `Troféu desbloqueado: ${def.title}`,
        details: def.description,
        stepsDelta: 0,
        tileIndex,
        lapNumber,
        achievementId: achId,
      });
    }
  }

  return {
    ...state,
    unlockedTrophies: unlocked,
    journeyAchievements: achievements,
    adventureLog: log,
  };
}

function advanceBoardInternal(
  playerId: string,
  board: BoardState,
  unlockedTrophies: TrophyUnlock[],
  journeyAchievements: JourneyAchievementRecord[],
  log: AdventureLogEntry[],
  rewardLedger: RewardLedgerEntry[],
  processedOps: string[],
  steps: number,
  reasonTitle: string
): {
  board: BoardState;
  unlockedTrophies: TrophyUnlock[];
  journeyAchievements: JourneyAchievementRecord[];
  log: AdventureLogEntry[];
  rewardLedger: RewardLedgerEntry[];
  processedOps: string[];
} {
  if (steps <= 0) {
    return {
      board,
      unlockedTrophies,
      journeyAchievements,
      log,
      rewardLedger,
      processedOps,
    };
  }

  const boardLength = EXPEDITION_BOARD_LENGTH;
  let currentTile = board.currentTile;
  let lapsCompleted = board.lapsCompleted;
  let claimedThisLap = [...board.claimedTileEventsThisLap];
  let completedTerritoriesThisLap = [
    ...(board.completedTerritoriesThisLap || []),
  ];
  let totalSteps = board.totalSteps;
  let expeditionSteps =
    typeof board.expeditionSteps === 'number'
      ? board.expeditionSteps
      : Math.max(0, currentTile - 1);
  const pendingEvents: SpecialEventNotice[] = [...board.pendingEvents];
  let nextTrophies = [...unlockedTrophies];
  let nextAchievements = [...journeyAchievements];
  let nextLog = [...log];
  let nextLedger = [...rewardLedger];
  let nextOps = [...processedOps];
  const nowIso = new Date().toISOString();

  const movePawn = (count: number) => {
    for (let i = 0; i < count; i++) {
      totalSteps += 1;
      if (currentTile >= boardLength) {
        // Leaving tile 160 starts the next 160-tile expedition lap at tile 1
        // (lap completion was already counted strictly once upon reaching 160)
        currentTile = 1;
        expeditionSteps = 0;
        claimedThisLap = [1];
        completedTerritoriesThisLap = [];
      } else {
        currentTile += 1;
        expeditionSteps = Math.min(boardLength, expeditionSteps + 1);

        // Territory completion celebration & milestone at tiles 40, 80, 120 (0 bonus steps)
        const territoryMilestone = TERRITORY_MILESTONES[currentTile];
        if (territoryMilestone && currentTile < boardLength) {
          const activeLap = lapsCompleted + 1;
          if (!completedTerritoriesThisLap.includes(territoryMilestone.territoryId)) {
            completedTerritoriesThisLap.push(territoryMilestone.territoryId);
          }
          if (!claimedThisLap.includes(currentTile)) {
            claimedThisLap.push(currentTile);
            const territoryDef = BOARD_TERRITORIES.find(
              (t) => t.id === territoryMilestone.territoryId
            );
            const terAchId = `ach:territory:exp160:lap_${activeLap}:t_${territoryMilestone.territoryId}`;
            nextAchievements = upsertJourneyAchievement(nextAchievements, {
              id: terAchId,
              playerId,
              kind: 'territory_milestone',
              sourceId: `territory_${territoryMilestone.territoryId}`,
              title: `${territoryMilestone.name} concluído`,
              description: `Você atravessou todas as 40 casas de ${territoryMilestone.name} na expedição ${activeLap}.`,
              tileIndex: currentTile,
              lapNumber: activeLap,
              unlockedAt: nowIso,
              routeVersion: BOARD_ROUTE_VERSION_EXPEDITION,
              conditionLabel: `Território ${territoryMilestone.territoryId} concluído (Casa ${currentTile})`,
              visualVariant: `territory_${territoryMilestone.territoryId}`,
            });
            pendingEvents.push({
              id: generateId('evt'),
              tileIndex: currentTile,
              kind: 'normal',
              title:
                territoryDef?.completionTitle ||
                `${territoryMilestone.name} Concluído!`,
              description:
                territoryDef?.completionDescription ||
                `Você atravessou todo o território ${territoryMilestone.name} e segue rumo ao próximo capítulo da Grande Expedição!`,
              bonusSteps: 0,
              eventCategory: 'territory_complete',
              territoryId: territoryMilestone.territoryId,
              territoryName: territoryMilestone.name,
            });
            nextLog = appendLog(nextLog, {
              kind: 'event',
              title: `Território concluído: ${territoryMilestone.name}`,
              details: `Alcançou o portal da Casa ${currentTile} na Grande Expedição.`,
              stepsDelta: 0,
              tileIndex: currentTile,
              lapNumber: activeLap,
              achievementId: terAchId,
            });
          }
        }

        // Check if reaching tile 160 (Grand Expedition lap completion, counted strictly once per lap)
        if (currentTile === boardLength) {
          if (!claimedThisLap.includes(boardLength)) {
            claimedThisLap.push(boardLength);
            if (!completedTerritoriesThisLap.includes(4)) {
              completedTerritoriesThisLap.push(4);
            }
            lapsCompleted += 1;
            const lapAchId = `ach:lap:exp160:${lapsCompleted}`;
            nextAchievements = upsertJourneyAchievement(nextAchievements, {
              id: `ach:territory:exp160:lap_${lapsCompleted}:t_4`,
              playerId,
              kind: 'territory_milestone',
              sourceId: 'territory_4',
              title: 'Jardins Reais e Grande Biblioteca concluído',
              description: `Você atravessou os Jardins Reais e chegou à Grande Biblioteca na expedição ${lapsCompleted}.`,
              tileIndex: boardLength,
              lapNumber: lapsCompleted,
              unlockedAt: nowIso,
              routeVersion: BOARD_ROUTE_VERSION_EXPEDITION,
              conditionLabel: `Território 4 concluído (Casa ${boardLength})`,
              visualVariant: 'territory_4',
            });
            nextAchievements = upsertJourneyAchievement(nextAchievements, {
              id: lapAchId,
              playerId,
              kind: 'lap_milestone',
              sourceId: `lap_${lapsCompleted}`,
              title: `Grande Expedição ${lapsCompleted} concluída`,
              description: `Marco da Grande Biblioteca Real celebrado ao concluir todas as ${boardLength} casas.`,
              tileIndex: boardLength,
              lapNumber: lapsCompleted,
              unlockedAt: nowIso,
              routeVersion: BOARD_ROUTE_VERSION_EXPEDITION,
              conditionLabel: `Casa ${boardLength} alcançada`,
              visualVariant: `lap_${lapsCompleted}`,
            });
            pendingEvents.push({
              id: generateId('evt'),
              tileIndex: boardLength,
              kind: 'finish',
              title: 'Grande Biblioteca Real Alcançada!',
              description: `Você completou todas as ${boardLength} casas da Grande Expedição (volta ${lapsCompleted}) e celebrou sob a cúpula com todas as conquistas preservadas!`,
              bonusSteps: 0,
              eventCategory: 'expedition_complete',
              territoryId: 4,
              territoryName: 'Jardins Reais e Grande Biblioteca',
            });
            nextLog = appendLog(nextLog, {
              kind: 'event',
              title: `Grande Expedição concluída (Volta ${lapsCompleted})`,
              details: `Alcançou a Grande Biblioteca Real na casa ${boardLength}.`,
              stepsDelta: 0,
              tileIndex: boardLength,
              lapNumber: lapsCompleted,
              achievementId: lapAchId,
            });
          }
        } else {
          // Unlock permanent relics even when passing through during multi-step jumps
          const steppedTile = getBoardTileByIndex(currentTile);
          const isFinalStepOfThisMove = i === count - 1;
          if (
            steppedTile?.relicUnlockId &&
            !isFinalStepOfThisMove &&
            !nextTrophies.some((t) => t.trophyId === steppedTile.relicUnlockId)
          ) {
            const relicDef = TROPHY_CATALOG.find(
              (t) => t.id === steppedTile.relicUnlockId
            );
            if (relicDef) {
              const res = addTrophyIfMissing(nextTrophies, relicDef.id);
              nextTrophies = res.list;
              const relicAchId = `ach:relic:${relicDef.id}`;
              const activeLap = lapsCompleted + 1;
              nextAchievements = upsertJourneyAchievement(nextAchievements, {
                id: relicAchId,
                playerId,
                kind: 'relic',
                sourceId: relicDef.id,
                title: relicDef.title,
                description: `Encontrada ao atravessar a Casa ${steppedTile.index} (${steppedTile.title}).`,
                tileIndex: steppedTile.index,
                lapNumber: activeLap,
                unlockedAt: nowIso,
                routeVersion: BOARD_ROUTE_VERSION_EXPEDITION,
                conditionLabel: `Passagem pela Casa ${steppedTile.index}`,
                visualVariant: relicDef.id,
              });
              pendingEvents.push({
                id: generateId('evt'),
                tileIndex: steppedTile.index,
                kind: steppedTile.kind,
                title: steppedTile.title,
                description: `Ao atravessar a casa ${steppedTile.index}, você encontrou a relíquia permanente ${relicDef.title}!`,
                bonusSteps: 0,
                relicTitle: relicDef.title,
                eventCategory: 'relic',
              });
              nextLog = appendLog(nextLog, {
                kind: 'event',
                title: `Relíquia obtida na passagem pela Casa ${steppedTile.index}`,
                details: relicDef.title,
                stepsDelta: 0,
                tileIndex: steppedTile.index,
                lapNumber: activeLap,
                achievementId: relicAchId,
              });
            }
          }
        }
      }
    }
  };

  const previousTile = board.currentTile;
  movePawn(steps);

  // Check exact landing tile special event (triggered at most once per lap)
  // Note: 'challenge' tiles are non-blocking Bingo discovery stops with 0 bonusSteps (handled separately after main missions).
  const landedTile = getBoardTileByIndex(currentTile);
  if (
    landedTile &&
    landedTile.kind !== 'normal' &&
    landedTile.kind !== 'start' &&
    landedTile.kind !== 'finish' &&
    landedTile.kind !== 'challenge' &&
    !claimedThisLap.includes(landedTile.index)
  ) {
    claimedThisLap.push(landedTile.index);
    const activeLap = lapsCompleted + 1;

    let relicTitle: string | undefined;
    let relicAchId: string | undefined;
    if (landedTile.relicUnlockId) {
      const relicDef = TROPHY_CATALOG.find(
        (t) => t.id === landedTile.relicUnlockId
      );
      if (relicDef) {
        relicTitle = relicDef.title;
        relicAchId = `ach:relic:${relicDef.id}`;
        const res = addTrophyIfMissing(nextTrophies, relicDef.id);
        nextTrophies = res.list;
        nextAchievements = upsertJourneyAchievement(nextAchievements, {
          id: relicAchId,
          playerId,
          kind: 'relic',
          sourceId: relicDef.id,
          title: relicDef.title,
          description: `Desbloqueada ao visitar a Casa ${landedTile.index} (${landedTile.title}).`,
          tileIndex: landedTile.index,
          lapNumber: activeLap,
          unlockedAt: nowIso,
          routeVersion: BOARD_ROUTE_VERSION_EXPEDITION,
          conditionLabel: `Visita à Casa ${landedTile.index}`,
          visualVariant: relicDef.id,
        });
      }
    }

    pendingEvents.push({
      id: generateId('evt'),
      tileIndex: landedTile.index,
      kind: landedTile.kind,
      title: landedTile.title,
      description: landedTile.description,
      bonusSteps: landedTile.bonusSteps,
      relicTitle,
      eventCategory: relicTitle ? 'relic' : 'tile_event',
    });

    nextLog = appendLog(nextLog, {
      kind: 'event',
      title: `Evento na Casa ${landedTile.index}: ${landedTile.title}`,
      details: landedTile.description,
      stepsDelta: landedTile.bonusSteps,
      tileIndex: landedTile.index,
      lapNumber: activeLap,
      achievementId: relicAchId,
    });

    if (landedTile.bonusSteps > 0) {
      const beforeBonusTile = currentTile;
      const tileOpId = `tile_bonus:lap_${lapsCompleted}:tile_${landedTile.index}:step_${totalSteps}`;
      movePawn(landedTile.bonusSteps);
      nextOps = [...nextOps, tileOpId];
      const tileLedgerEntry: RewardLedgerEntry = {
        id: generateId('rew_led'),
        operationId: tileOpId,
        source: 'tile_event',
        sourceId: String(landedTile.index),
        title: `Evento: ${landedTile.title}`,
        stepsAwarded: landedTile.bonusSteps,
        fromTile: beforeBonusTile,
        toTile: currentTile,
        createdAt: new Date().toISOString(),
      };
      nextLedger = [tileLedgerEntry, ...nextLedger].slice(0, 200);
    }
  }

  nextLog = appendLog(nextLog, {
    kind: 'mission',
    title: reasonTitle,
    details: `Peão avançou da casa ${previousTile} para a casa ${currentTile}.`,
    stepsDelta: steps,
    tileIndex: currentTile,
    lapNumber: lapsCompleted + 1,
  });

  return {
    board: {
      ...board,
      currentTile,
      previousTile,
      totalSteps,
      expeditionSteps,
      lapsCompleted,
      routeVersion: BOARD_ROUTE_VERSION_EXPEDITION,
      boardLength: EXPEDITION_BOARD_LENGTH,
      completedTerritoriesThisLap: Array.from(
        new Set(completedTerritoriesThisLap)
      ).sort((a, b) => a - b),
      claimedTileEventsThisLap: claimedThisLap,
      pendingEvents,
    },
    unlockedTrophies: nextTrophies,
    journeyAchievements: nextAchievements,
    log: nextLog,
    rewardLedger: nextLedger,
    processedOps: nextOps,
  };
}

export function grantBoardReward(
  state: GameSaveData,
  params: {
    operationId: string;
    source: RewardSource;
    sourceId: string;
    title: string;
    steps: number;
  }
): { nextState: GameSaveData; granted: boolean; stepsAwarded: number } {
  const { operationId, source, sourceId, title, steps } = params;

  if (
    state.processedOperationIds.includes(operationId) ||
    state.rewardLedger.some((entry) => entry.operationId === operationId)
  ) {
    return { nextState: state, granted: false, stepsAwarded: 0 };
  }

  const normalizedSteps = Math.max(0, Math.round(steps));
  if (normalizedSteps === 0) {
    return {
      nextState: {
        ...state,
        processedOperationIds: [...state.processedOperationIds, operationId],
      },
      granted: true,
      stepsAwarded: 0,
    };
  }

  const fromTile = state.board.currentTile;
  const advanced = advanceBoardInternal(
    state.profile.id,
    state.board,
    state.unlockedTrophies,
    state.journeyAchievements || [],
    state.adventureLog,
    state.rewardLedger,
    [...state.processedOperationIds, operationId],
    normalizedSteps,
    title
  );

  const ledgerEntry: RewardLedgerEntry = {
    id: generateId('rew_led'),
    operationId,
    source,
    sourceId,
    title,
    stepsAwarded: normalizedSteps,
    fromTile,
    toTile: advanced.board.currentTile,
    createdAt: new Date().toISOString(),
  };

  const nextState = evaluateTrophies({
    ...state,
    board: advanced.board,
    unlockedTrophies: advanced.unlockedTrophies,
    journeyAchievements: advanced.journeyAchievements,
    adventureLog: advanced.log,
    processedOperationIds: advanced.processedOps,
    rewardLedger: [ledgerEntry, ...advanced.rewardLedger].slice(0, 200),
  });

  return {
    nextState,
    granted: true,
    stepsAwarded: normalizedSteps,
  };
}

export const CLUB_WEEKLY_CHALLENGE_BONUS_STEPS = 2;

export function buildClubWeeklyChallengeOperationId(
  clubId: string,
  weekKey: string
): string {
  const safeClubId = String(clubId || '').trim().slice(0, 64);
  const safeWeekKey = String(weekKey || '').trim().slice(0, 16);
  return `club_weekly_challenge:${safeClubId}:${safeWeekKey}`;
}

export function hasClaimedClubWeeklyChallengeReward(
  state: Pick<GameSaveData, 'processedOperationIds' | 'rewardLedger'>,
  clubId: string,
  weekKey: string
): boolean {
  const cleanClubId = String(clubId || '').trim();
  const cleanWeekKey = String(weekKey || '').trim();
  if (!cleanClubId || !cleanWeekKey) return false;
  const operationId = buildClubWeeklyChallengeOperationId(
    cleanClubId,
    cleanWeekKey
  );
  return (
    state.processedOperationIds.includes(operationId) ||
    state.rewardLedger.some((entry) => entry.operationId === operationId)
  );
}

/**
 * Credits +2 bonus steps on the expedition board when a club's weekly collective
 * challenge reaches 100%, strictly for active members who contributed valid
 * reading minutes (> 0 min) in that week.
 *
 * Strictly idempotent per (player, clubId, weekKey) via GameSaveData v6's
 * processedOperationIds + rewardLedger (safe across reloads, cloud sync, and
 * multi-device merges, while preserving 1..160 board bounds and firestore.rules).
 */
export function claimClubWeeklyChallengeReward(
  state: GameSaveData,
  params: {
    clubId: string;
    clubName?: string;
    weekKey: string;
    isChallengeCompleted: boolean;
    playerContributedMinutes: number;
    playerContributed?: boolean;
  }
): {
  nextState: GameSaveData;
  granted: boolean;
  stepsAwarded: number;
  alreadyClaimed: boolean;
  operationId: string;
} {
  const cleanClubId = String(params.clubId || '').trim();
  const cleanWeekKey = String(params.weekKey || '').trim();
  const operationId = buildClubWeeklyChallengeOperationId(
    cleanClubId,
    cleanWeekKey
  );

  if (!cleanClubId || !/^\d{4}-W\d{2}$/.test(cleanWeekKey)) {
    return {
      nextState: state,
      granted: false,
      stepsAwarded: 0,
      alreadyClaimed: false,
      operationId,
    };
  }

  if (hasClaimedClubWeeklyChallengeReward(state, cleanClubId, cleanWeekKey)) {
    return {
      nextState: state,
      granted: false,
      stepsAwarded: 0,
      alreadyClaimed: true,
      operationId,
    };
  }

  const hasExplicitEligibility = typeof params.playerContributed === 'boolean';
  const contributedMinutes = Number(params.playerContributedMinutes);
  const isEligibleContributor = hasExplicitEligibility
    ? params.playerContributed === true
    : Number.isFinite(contributedMinutes) && contributedMinutes > 0;

  if (!params.isChallengeCompleted || !isEligibleContributor) {
    return {
      nextState: state,
      granted: false,
      stepsAwarded: 0,
      alreadyClaimed: false,
      operationId,
    };
  }

  const safeClubName = String(params.clubName || 'Clube').trim().slice(0, 48);
  const rewardResult = grantBoardReward(state, {
    operationId,
    source: 'club_challenge',
    sourceId: `${cleanClubId}:${cleanWeekKey}`,
    title: `Baú do Desafio Semanal (${safeClubName || 'Clube'})`,
    steps: CLUB_WEEKLY_CHALLENGE_BONUS_STEPS,
  });

  return {
    nextState: rewardResult.nextState,
    granted: rewardResult.granted,
    stepsAwarded: rewardResult.stepsAwarded,
    alreadyClaimed: !rewardResult.granted,
    operationId,
  };
}

export const CLUB_COMMON_BOOK_CHALLENGE_BONUS_STEPS = 2;

export function buildClubCommonBookChallengeOperationId(
  clubId: string,
  cycleId: string
): string {
  const safeClubId = String(clubId || '').trim().slice(0, 64);
  const safeCycleId = String(cycleId || '').trim().slice(0, 48);
  return `club_common_book:${safeClubId}:${safeCycleId}`;
}

export function hasClaimedClubCommonBookChallengeReward(
  state: Pick<GameSaveData, 'processedOperationIds' | 'rewardLedger'>,
  clubId: string,
  cycleId: string
): boolean {
  const cleanClubId = String(clubId || '').trim();
  const cleanCycleId = String(cycleId || '').trim();
  if (!cleanClubId || !cleanCycleId) return false;
  const operationId = buildClubCommonBookChallengeOperationId(
    cleanClubId,
    cleanCycleId
  );
  return (
    state.processedOperationIds.includes(operationId) ||
    state.rewardLedger.some((entry) => entry.operationId === operationId)
  );
}

/**
 * Credits +2 bonus steps on the expedition board when the club's official
 * "Livro em Comum" goal reaches 100%, strictly for active members who had real
 * contribution on that specific book (> 0 pages read or >= 1 valid 10+ min session).
 *
 * Strictly idempotent per (player, clubId, cycleId) via GameSaveData v6's
 * processedOperationIds + rewardLedger (safe across reloads, cloud sync, and
 * multi-device merges, while preserving 1..160 board bounds and firestore.rules).
 */
export function claimClubCommonBookChallengeReward(
  state: GameSaveData,
  params: {
    clubId: string;
    clubName?: string;
    cycleId: string;
    bookTitle?: string;
    isChallengeCompleted: boolean;
    playerContributedPages: number;
    playerValidSessions?: number;
  }
): {
  nextState: GameSaveData;
  granted: boolean;
  stepsAwarded: number;
  alreadyClaimed: boolean;
  operationId: string;
} {
  const cleanClubId = String(params.clubId || '').trim();
  const cleanCycleId = String(params.cycleId || '').trim();
  const operationId = buildClubCommonBookChallengeOperationId(
    cleanClubId,
    cleanCycleId
  );

  if (!cleanClubId || !/^[a-zA-Z0-9_-]{3,48}$/.test(cleanCycleId)) {
    return {
      nextState: state,
      granted: false,
      stepsAwarded: 0,
      alreadyClaimed: false,
      operationId,
    };
  }

  if (hasClaimedClubCommonBookChallengeReward(state, cleanClubId, cleanCycleId)) {
    return {
      nextState: state,
      granted: false,
      stepsAwarded: 0,
      alreadyClaimed: true,
      operationId,
    };
  }

  const contributedPages = Number(params.playerContributedPages);
  const validSessions = Number(params.playerValidSessions ?? 0);
  const hasRealContribution =
    (Number.isFinite(contributedPages) && contributedPages > 0) ||
    (Number.isFinite(validSessions) && validSessions >= 1);

  if (!params.isChallengeCompleted || !hasRealContribution) {
    return {
      nextState: state,
      granted: false,
      stepsAwarded: 0,
      alreadyClaimed: false,
      operationId,
    };
  }

  const safeBookTitle = String(params.bookTitle || 'Livro em Comum')
    .trim()
    .slice(0, 48);
  const safeClubName = String(params.clubName || 'Clube').trim().slice(0, 32);
  const rewardResult = grantBoardReward(state, {
    operationId,
    source: 'club_challenge',
    sourceId: `${cleanClubId}:book:${cleanCycleId}`.slice(0, 120),
    title: `Livro em Comum (${safeClubName || 'Clube'}): ${safeBookTitle || 'Meta'}`,
    steps: CLUB_COMMON_BOOK_CHALLENGE_BONUS_STEPS,
  });

  return {
    nextState: rewardResult.nextState,
    granted: rewardResult.granted,
    stepsAwarded: rewardResult.stepsAwarded,
    alreadyClaimed: !rewardResult.granted,
    operationId,
  };
}

export function completeOnboarding(
  state: GameSaveData,
  input: {
    name: string;
    readerTitle: string;
    pawnId: PawnId;
    initialBook?: {
      title: string;
      author: string;
      totalPages: number;
      genre: string;
      personalReward: string;
    };
  }
): GameSaveData {
  const now = new Date().toISOString();
  let nextState: GameSaveData = {
    ...state,
    onboarded: true,
    profile: {
      ...state.profile,
      name: input.name.trim() || 'Leitor Aventureiro',
      readerTitle: input.readerTitle.trim() || 'Viajante de Histórias',
      pawnId: input.pawnId,
      updatedAt: now,
    },
    adventureLog: appendLog(state.adventureLog, {
      kind: 'event',
      title: 'Expedição Iniciada',
      details: `${input.name.trim() || 'Leitor'} escolheu ${input.pawnId} e entrou no tabuleiro.`,
      stepsDelta: 0,
    }),
  };

  if (input.initialBook && input.initialBook.title.trim()) {
    nextState = addBook(nextState, {
      title: input.initialBook.title,
      author: input.initialBook.author || 'Autor desconhecido',
      totalPages: Math.max(10, input.initialBook.totalPages || 200),
      genre: input.initialBook.genre || 'Ficção',
      status: 'reading',
      personalReward: input.initialBook.personalReward,
    });
  }

  return nextState;
}

export function pickWeightedCategory(): MissionCategory {
  const categories = GAME_CONFIG.rouletteCategories;
  const totalWeight = categories.reduce((sum, c) => sum + c.weight, 0);
  let roll = Math.random() * totalWeight;
  for (const cat of categories) {
    if (roll < cat.weight) return cat.id;
    roll -= cat.weight;
  }
  return 'free_reading';
}

export function getRouletteDurationForCategory(
  category: MissionCategory
): MissionDuration {
  const meta = GAME_CONFIG.rouletteCategories.find((c) => c.id === category);
  return meta ? meta.durationMinutes : 10;
}

export function getMinValidSessionMs(isDemoMode = false): number {
  return isDemoMode
    ? MIN_VALID_READING_MINUTES * 1000
    : MIN_VALID_READING_MINUTES * 60 * 1000;
}

export function isSessionBelowMinimumDuration(
  elapsedMs: number,
  isDemoMode = false
): boolean {
  const safeMs = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  return safeMs < getMinValidSessionMs(isDemoMode);
}

export function pickMissionDuration(category?: MissionCategory): MissionDuration {
  if (category) {
    return getRouletteDurationForCategory(category);
  }
  const pickedCategory = pickWeightedCategory();
  return getRouletteDurationForCategory(pickedCategory);
}

export function spinMissionRoulette(
  state: GameSaveData,
  forcedCategory?: MissionCategory,
  forcedDuration?: MissionDuration,
  bookId?: string
): {
  nextState: GameSaveData;
  mission: ActiveMission;
} {
  // Never overwrite an active mission already running or paused
  if (
    state.activeMission &&
    (state.activeMission.status === 'running' ||
      state.activeMission.status === 'paused')
  ) {
    return { nextState: state, mission: state.activeMission };
  }

  const daily = normalizeDailyProgress(state.dailyProgress);
  const isDemoMode = state.profile.demoSpeedTimer;
  const canReceiveReward =
    daily.rewardedQuickMissionsCount < state.profile.dailyQuickMissionLimit;

  const category = forcedCategory ?? pickWeightedCategory();
  const durationMinutes = forcedDuration ?? getRouletteDurationForCategory(category);
  const pool = QUICK_MISSION_TEMPLATES.filter((m) => m.category === category);
  const lastTitle = state.missionHistory[0]?.title;
  const filteredPool =
    pool.length > 1 ? pool.filter((m) => m.title !== lastTitle) : pool;
  const template =
    filteredPool[Math.floor(Math.random() * filteredPool.length)] ?? pool[0];

  const baseReward = GAME_CONFIG.quickMissionRewards[durationMinutes];
  const targetDurationMs = isDemoMode
    ? durationMinutes * 1000
    : durationMinutes * 60 * 1000;

  const linkedBook = bookId ? state.books.find((b) => b.id === bookId) : undefined;
  const mission: ActiveMission = {
    id: generateId('mis'),
    mode: 'roulette',
    title: template.title,
    prompt: template.prompt,
    category,
    durationMinutes,
    targetDurationMs,
    isDemoMode,
    rewardSteps: canReceiveReward ? baseReward : 0,
    bookId,
    startBookPage:
      linkedBook && linkedBook.format !== 'audiobook'
        ? linkedBook.currentPage
        : undefined,
    status: 'ready',
    accumulatedElapsedMs: 0,
    lastResumedAtMs: null,
    createdAt: new Date().toISOString(),
    isRewardedDaily: canReceiveReward && !isDemoMode,
  };

  return {
    mission,
    nextState: {
      ...state,
      dailyProgress: daily,
      activeMission: mission,
    },
  };
}

export function isFreeReadingMission(
  mission: ActiveMission | null | undefined
): boolean {
  return mission?.mode === 'free_reading';
}

export interface FreeReadingNextMilestone {
  minutes: number;
  rewardSteps: number;
  targetMs: number;
  remainingMs: number;
  progressPct: number;
}

export interface FreeReadingProgress {
  effectiveMs: number;
  effectiveMinutes: number;
  achievedMilestoneMinutes: number;
  rewardSteps: number;
  milestonesReached: number[];
  nextMilestone: FreeReadingNextMilestone | null;
  cappedAtMax: boolean;
}

/**
 * Evaluates progressive, NON-cumulative reward milestones for Leitura Livre.
 * Real mode: 10m->1, 25m->2, 40m->3, 55m->4, 70m->5, 85m->6, 100m->7, 115m->8 (capped at 8).
 * Demo mode: 1s per minute (10s->1 .. 115s->8), matching Roulette demo convention.
 */
export function evaluateFreeReadingProgress(
  elapsedMs: number,
  isDemoMode = false
): FreeReadingProgress {
  const safeMs =
    Number.isFinite(elapsedMs) && elapsedMs > 0
      ? Math.min(MAX_FREE_READING_TOTAL_MS, Math.floor(elapsedMs))
      : 0;
  const unitMs = isDemoMode ? 1000 : 60 * 1000;
  const effectiveMinutes = Math.floor(safeMs / unitMs);

  let achievedMilestoneMinutes = 0;
  let rewardSteps = 0;
  const milestonesReached: number[] = [];
  let nextMilestone: FreeReadingNextMilestone | null = null;
  let prevThresholdMs = 0;

  for (const milestone of FREE_READING_MILESTONES) {
    const targetMs = milestone.minutes * unitMs;
    if (safeMs >= targetMs) {
      achievedMilestoneMinutes = milestone.minutes;
      rewardSteps = milestone.rewardSteps;
      milestonesReached.push(milestone.minutes);
      prevThresholdMs = targetMs;
    } else if (!nextMilestone) {
      const span = Math.max(1, targetMs - prevThresholdMs);
      const progressWithinSpan = Math.max(0, safeMs - prevThresholdMs);
      nextMilestone = {
        minutes: milestone.minutes,
        rewardSteps: milestone.rewardSteps,
        targetMs,
        remainingMs: Math.max(0, targetMs - safeMs),
        progressPct: Math.min(100, Math.round((progressWithinSpan / span) * 100)),
      };
    }
  }

  return {
    effectiveMs: safeMs,
    effectiveMinutes,
    achievedMilestoneMinutes,
    rewardSteps,
    milestonesReached,
    nextMilestone,
    cappedAtMax: nextMilestone === null && milestonesReached.length === FREE_READING_MILESTONES.length,
  };
}

/**
 * Starts a progressive stopwatch Leitura Livre session.
 * Strictly prevents running concurrently with an active/paused/ready Roulette or Free Reading session.
 */
export function startFreeReadingSession(
  state: GameSaveData,
  options?: { bookId?: string; nowMs?: number }
): {
  nextState: GameSaveData;
  mission: ActiveMission | null;
  error?: string;
} {
  if (state.activeMission) {
    if (
      state.activeMission.status === 'running' ||
      state.activeMission.status === 'paused'
    ) {
      return {
        nextState: state,
        mission: null,
        error:
          'Já existe uma sessão de leitura em andamento ou pausada. Conclua ou abandone a sessão atual primeiro.',
      };
    }
    if (state.activeMission.status === 'ready') {
      return {
        nextState: state,
        mission: null,
        error:
          'Existe uma missão da Roleta sorteada aguardando. Inicie ou descarte a missão sorteada antes de iniciar a Leitura Livre.',
      };
    }
  }

  const nowMs = options?.nowMs ?? Date.now();
  const daily = normalizeDailyProgress(state.dailyProgress);
  const isDemoMode = Boolean(state.profile.demoSpeedTimer);
  const canReceiveReward =
    daily.rewardedQuickMissionsCount < state.profile.dailyQuickMissionLimit;

  const bookId = options?.bookId;
  const linkedBook = bookId ? state.books.find((b) => b.id === bookId) : undefined;

  const integrity: ReadingSessionIntegrity = {
    startedAtMs: nowMs,
    lastCheckpointAtMs: nowMs,
    effectiveElapsedMs: 0,
    pauseCount: 0,
    segments: [],
    clientClockDriftSuspected: false,
    clockDriftEvents: 0,
    validationSource: 'client_local',
  };

  const mission: ActiveMission = {
    id: generateId('fr'),
    mode: 'free_reading',
    title: 'Leitura Livre',
    prompt:
      'Leia no seu ritmo. Cada marco de tempo amplia sua recompensa no tabuleiro (até +8 casas em 115 min).',
    category: 'free_reading',
    durationMinutes: 0,
    targetDurationMs: 0,
    isDemoMode,
    rewardSteps: 0,
    achievedMilestoneMinutes: 0,
    milestonesReached: [],
    sessionIntegrity: integrity,
    bookId,
    startBookPage:
      linkedBook && linkedBook.format !== 'audiobook'
        ? linkedBook.currentPage
        : undefined,
    status: 'running',
    accumulatedElapsedMs: 0,
    lastResumedAtMs: nowMs,
    createdAt: new Date(nowMs).toISOString(),
    isRewardedDaily: canReceiveReward && !isDemoMode,
  };

  return {
    mission,
    nextState: {
      ...state,
      dailyProgress: daily,
      activeMission: mission,
    },
  };
}

export function getMissionTargetMs(
  mission: ActiveMission,
  demoSpeedTimer: boolean
): number {
  if (isFreeReadingMission(mission)) {
    return 0;
  }
  if (typeof mission.targetDurationMs === 'number' && mission.targetDurationMs > 0) {
    return mission.targetDurationMs;
  }
  if (demoSpeedTimer) {
    return mission.durationMinutes * 1000;
  }
  return mission.durationMinutes * 60 * 1000;
}

function computeSafeRunningSegment(
  mission: ActiveMission,
  nowMs: number,
  options?: { maxSegmentDeltaMs?: number }
): { segmentDeltaMs: number; driftSuspected: boolean } {
  if (mission.status !== 'running' || mission.lastResumedAtMs === null) {
    return { segmentDeltaMs: 0, driftSuspected: false };
  }
  const rawDelta = nowMs - mission.lastResumedAtMs;
  if (!Number.isFinite(rawDelta)) {
    return { segmentDeltaMs: 0, driftSuspected: true };
  }
  // Backward clock manipulation guard
  if (rawDelta < 0) {
    return { segmentDeltaMs: 0, driftSuspected: rawDelta < -5000 };
  }

  let cap = Infinity;
  let driftSuspected = false;

  if (isFreeReadingMission(mission)) {
    cap = Math.min(cap, MAX_FREE_READING_SEGMENT_MS);
  }
  if (
    typeof options?.maxSegmentDeltaMs === 'number' &&
    Number.isFinite(options.maxSegmentDeltaMs) &&
    options.maxSegmentDeltaMs >= 0
  ) {
    cap = Math.min(cap, options.maxSegmentDeltaMs);
  }

  if (rawDelta > cap) {
    driftSuspected = true;
    return { segmentDeltaMs: Math.floor(cap), driftSuspected };
  }

  return { segmentDeltaMs: Math.floor(rawDelta), driftSuspected: false };
}

export function computeMissionElapsedMs(
  mission: ActiveMission,
  nowMs = Date.now(),
  options?: { maxSegmentDeltaMs?: number }
): number {
  const base =
    Number.isFinite(mission.accumulatedElapsedMs) && mission.accumulatedElapsedMs > 0
      ? Math.floor(mission.accumulatedElapsedMs)
      : 0;

  if (mission.status === 'running' && mission.lastResumedAtMs !== null) {
    const { segmentDeltaMs } = computeSafeRunningSegment(mission, nowMs, options);
    const total = base + segmentDeltaMs;
    return isFreeReadingMission(mission)
      ? Math.min(MAX_FREE_READING_TOTAL_MS, total)
      : total;
  }

  return isFreeReadingMission(mission)
    ? Math.min(MAX_FREE_READING_TOTAL_MS, base)
    : base;
}

export function getMissionRemainingMs(
  mission: ActiveMission,
  demoSpeedTimer: boolean,
  nowMs = Date.now()
): number {
  if (isFreeReadingMission(mission)) {
    return 0;
  }
  const target = getMissionTargetMs(mission, demoSpeedTimer);
  const elapsed = computeMissionElapsedMs(mission, nowMs);
  return Math.max(0, target - elapsed);
}

export type MissionDisplayStatus =
  | 'Sorteada'
  | 'Em andamento'
  | 'Pausada'
  | 'Concluída';

export function getMissionStatusLabel(
  mission: ActiveMission,
  isTimerFinished = false
): MissionDisplayStatus {
  if (isFreeReadingMission(mission)) {
    if (mission.status === 'completed') return 'Concluída';
    if (mission.status === 'paused') return 'Pausada';
    return 'Em andamento';
  }
  if (mission.status === 'completed' || isTimerFinished) {
    return 'Concluída';
  }
  if (mission.status === 'running') {
    return 'Em andamento';
  }
  if (mission.status === 'paused') {
    return 'Pausada';
  }
  return 'Sorteada';
}

export function startOrResumeMission(
  state: GameSaveData,
  bookId?: string,
  nowMs = Date.now()
): GameSaveData {
  if (!state.activeMission) return state;
  const m = state.activeMission;
  if (m.status === 'completed' || m.status === 'abandoned') return state;
  if (m.status === 'running') return state;

  const effectiveBookId = bookId !== undefined ? bookId : m.bookId;
  const bookChanged = effectiveBookId !== m.bookId;
  const linkedBook = effectiveBookId
    ? state.books.find((b) => b.id === effectiveBookId)
    : undefined;
  const startBookPage =
    !effectiveBookId || linkedBook?.format === 'audiobook'
      ? undefined
      : m.status === 'ready' || bookChanged || m.startBookPage === undefined
      ? linkedBook?.currentPage
      : m.startBookPage;

  const nextIntegrity: ReadingSessionIntegrity | undefined = m.sessionIntegrity
    ? {
        ...m.sessionIntegrity,
        lastCheckpointAtMs: nowMs,
      }
    : undefined;

  const updated: ActiveMission = {
    ...m,
    bookId: effectiveBookId,
    startBookPage,
    status: 'running',
    lastResumedAtMs: nowMs,
    ...(nextIntegrity ? { sessionIntegrity: nextIntegrity } : {}),
  };
  return {
    ...state,
    activeMission: updated,
  };
}

export function pauseActiveMission(
  state: GameSaveData,
  nowMs = Date.now(),
  options?: { maxSegmentDeltaMs?: number }
): GameSaveData {
  if (!state.activeMission || state.activeMission.status !== 'running') {
    return state;
  }
  const m = state.activeMission;
  const { segmentDeltaMs, driftSuspected } = computeSafeRunningSegment(
    m,
    nowMs,
    options
  );
  const elapsed = computeMissionElapsedMs(m, nowMs, options);

  const prevIntegrity = m.sessionIntegrity;
  let nextIntegrity: ReadingSessionIntegrity | undefined = prevIntegrity;
  if (prevIntegrity || isFreeReadingMission(m)) {
    const segStart = m.lastResumedAtMs ?? nowMs;
    const closedSegment: ReadingSessionSegment = {
      startedAtMs: segStart,
      endedAtMs: segStart + segmentDeltaMs,
      durationMs: segmentDeltaMs,
    };
    const prevSegments = prevIntegrity?.segments ?? [];
    nextIntegrity = {
      startedAtMs: prevIntegrity?.startedAtMs ?? segStart,
      lastCheckpointAtMs: nowMs,
      effectiveElapsedMs: elapsed,
      pauseCount: (prevIntegrity?.pauseCount ?? 0) + 1,
      segments: [...prevSegments, closedSegment].slice(-100),
      clientClockDriftSuspected:
        Boolean(prevIntegrity?.clientClockDriftSuspected) || driftSuspected,
      clockDriftEvents:
        (prevIntegrity?.clockDriftEvents ?? 0) + (driftSuspected ? 1 : 0),
      validationSource: prevIntegrity?.validationSource ?? 'client_local',
    };
  }

  let freeReadingPatch: Partial<ActiveMission> = {};
  if (isFreeReadingMission(m)) {
    const progress = evaluateFreeReadingProgress(elapsed, Boolean(m.isDemoMode));
    freeReadingPatch = {
      achievedMilestoneMinutes: progress.achievedMilestoneMinutes,
      milestonesReached: progress.milestonesReached,
      rewardSteps: progress.rewardSteps,
    };
  }

  const updated: ActiveMission = {
    ...m,
    ...freeReadingPatch,
    status: 'paused',
    accumulatedElapsedMs: elapsed,
    lastResumedAtMs: null,
    ...(nextIntegrity ? { sessionIntegrity: nextIntegrity } : {}),
  };
  return {
    ...state,
    activeMission: updated,
  };
}

/**
 * Guards an active running session against live client wall-clock jumps while the
 * reading screen stays visible: seals the segment using trusted monotonic delta,
 * re-anchors `lastResumedAtMs = nowMs`, and flags `clientClockDriftSuspected`.
 */
export function recordMissionClockAnomaly(
  state: GameSaveData,
  nowMs: number,
  trustedDeltaMs: number
): GameSaveData {
  const m = state.activeMission;
  if (!m || m.status !== 'running' || m.lastResumedAtMs === null) {
    return state;
  }

  const safeDelta =
    Number.isFinite(trustedDeltaMs) && trustedDeltaMs > 0
      ? Math.min(MAX_FREE_READING_SEGMENT_MS, Math.floor(trustedDeltaMs))
      : 0;
  const base =
    Number.isFinite(m.accumulatedElapsedMs) && m.accumulatedElapsedMs > 0
      ? Math.floor(m.accumulatedElapsedMs)
      : 0;
  const nextElapsed = isFreeReadingMission(m)
    ? Math.min(MAX_FREE_READING_TOTAL_MS, base + safeDelta)
    : base + safeDelta;

  const prevIntegrity = m.sessionIntegrity;
  const segStart = m.lastResumedAtMs;
  const closedSegment: ReadingSessionSegment = {
    startedAtMs: segStart,
    endedAtMs: segStart + safeDelta,
    durationMs: safeDelta,
  };

  const nextIntegrity: ReadingSessionIntegrity = {
    startedAtMs: prevIntegrity?.startedAtMs ?? segStart,
    lastCheckpointAtMs: nowMs,
    effectiveElapsedMs: nextElapsed,
    pauseCount: prevIntegrity?.pauseCount ?? 0,
    segments: [...(prevIntegrity?.segments ?? []), closedSegment].slice(-100),
    clientClockDriftSuspected: true,
    clockDriftEvents: (prevIntegrity?.clockDriftEvents ?? 0) + 1,
    validationSource: prevIntegrity?.validationSource ?? 'client_local',
  };

  return {
    ...state,
    activeMission: {
      ...m,
      accumulatedElapsedMs: nextElapsed,
      lastResumedAtMs: nowMs,
      sessionIntegrity: nextIntegrity,
    },
  };
}

export interface ReadingStatisticsSummary {
  totalCompletedSessions: number;
  freeReadingSessionsCount: number;
  rouletteSessionsCount: number;
  totalEffectiveMinutes: number;
}

export function computeReadingStatistics(
  missionHistory: ActiveMission[]
): ReadingStatisticsSummary {
  let totalCompletedSessions = 0;
  let freeReadingSessionsCount = 0;
  let rouletteSessionsCount = 0;
  let totalEffectiveMinutes = 0;

  for (const m of missionHistory) {
    if (m.status !== 'completed' || m.isDemoMode) continue;
    totalCompletedSessions += 1;
    if (isFreeReadingMission(m)) {
      freeReadingSessionsCount += 1;
      const minsFromMs = Math.floor(Math.max(0, m.accumulatedElapsedMs) / 60000);
      totalEffectiveMinutes += Math.max(m.durationMinutes || 0, minsFromMs);
    } else {
      rouletteSessionsCount += 1;
      const minsFromMs = Math.floor(Math.max(0, m.accumulatedElapsedMs) / 60000);
      totalEffectiveMinutes += m.endedEarlyWithoutReward
        ? minsFromMs
        : Math.max(m.durationMinutes || 0, minsFromMs);
    }
  }

  return {
    totalCompletedSessions,
    freeReadingSessionsCount,
    rouletteSessionsCount,
    totalEffectiveMinutes,
  };
}

export function assignBookToActiveMission(
  state: GameSaveData,
  bookId?: string
): GameSaveData {
  if (!state.activeMission || isReadingModeLocked(state)) return state;
  const linkedBook = bookId
    ? state.books.find((b) => b.id === bookId)
    : undefined;
  const bookChanged = bookId !== state.activeMission.bookId;
  const startBookPage =
    !bookId || linkedBook?.format === 'audiobook'
      ? undefined
      : bookChanged || state.activeMission.startBookPage === undefined
      ? linkedBook?.currentPage
      : state.activeMission.startBookPage;

  return {
    ...state,
    activeMission: {
      ...state.activeMission,
      bookId,
      startBookPage,
    },
  };
}

export function abandonActiveMission(state: GameSaveData): GameSaveData {
  if (!state.activeMission) return state;
  const abandoned: ActiveMission = {
    ...state.activeMission,
    status: 'abandoned',
    lastResumedAtMs: null,
  };
  return {
    ...state,
    activeMission: null,
    missionHistory: [abandoned, ...state.missionHistory].slice(0, 60),
  };
}

/**
 * Discards an unstarted ('ready') mission drawn from the roulette without any
 * penalty, daily quota consumption, or abandoned-session history entry.
 * If the mission is already paused or running, it is left untouched (use abandonActiveMission explicitly).
 */
export function discardReadyMission(state: GameSaveData): GameSaveData {
  if (!state.activeMission || state.activeMission.status !== 'ready') {
    return state;
  }
  return {
    ...state,
    activeMission: null,
  };
}

export interface BingoEligibilityHints {
  completedMission?: ActiveMission;
  pageAdvance?: {
    bookId: string;
    deltaFromMax: number;
    newMaxPage: number;
    crossedQuarterBook?: boolean;
    crossedHalfBook: boolean;
    crossedThreeQuartersBook?: boolean;
    sourceTag: string;
  };
  sessionPageProgress?: {
    missionId: string;
    bookId: string;
    startPage: number;
    endPage: number;
    isDemoMode: boolean;
    endedEarlyWithoutReward: boolean;
  };
  addedBookId?: string;
  startedBookId?: string;
  completedBookId?: string;
  ratedBookId?: string;
}

function getPreviousLocalDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() - 1);
  return getLocalDateKey(dt);
}

/**
 * Evaluates auto-verifiable Bingo cells and promotes them to `eligible: true`
 * WITHOUT marking them or granting board steps. Recorded event keys prevent
 * the same session/book milestone from firing multiple times across rounds.
 */
export function evaluateBingoEligibility(
  state: GameSaveData,
  hints?: BingoEligibilityHints
): { nextState: GameSaveData; newlyEligibleCells: BingoCell[] } {
  const bingoStartedAt = state.bingo.startedAt || '';
  const bingoStartedDateKey = bingoStartedAt
    ? getLocalDateKey(new Date(bingoStartedAt))
    : '';
  const usedKeys = new Set(state.usedBingoEventKeys || []);
  const nowIso = new Date().toISOString();
  const newlyEligibleCells: BingoCell[] = [];

  const isEligibleRealMission = (m: ActiveMission): boolean =>
    m.status === 'completed' &&
    !m.isDemoMode &&
    !m.endedEarlyWithoutReward &&
    m.durationMinutes >= MIN_VALID_READING_MINUTES;

  // Deduplicated valid real sessions recorded since this Bingo card started
  // Always include hints.completedMission (it was just completed on this active card, even under simulated clocks)
  const roundMissionMap = new Map<string, ActiveMission>();
  if (hints?.completedMission && isEligibleRealMission(hints.completedMission)) {
    roundMissionMap.set(hints.completedMission.id, hints.completedMission);
  }
  for (const m of state.missionHistory) {
    if (
      isEligibleRealMission(m) &&
      (!bingoStartedAt || (m.completedAt || m.createdAt) >= bingoStartedAt) &&
      !roundMissionMap.has(m.id)
    ) {
      roundMissionMap.set(m.id, m);
    }
  }
  const realMissions = Array.from(roundMissionMap.values());

  // All valid historical real sessions (deduplicated) for consecutive-day streaks
  const allValidMissionMap = new Map<string, ActiveMission>();
  if (hints?.completedMission && isEligibleRealMission(hints.completedMission)) {
    allValidMissionMap.set(hints.completedMission.id, hints.completedMission);
  }
  for (const m of state.missionHistory) {
    if (isEligibleRealMission(m) && !allValidMissionMap.has(m.id)) {
      allValidMissionMap.set(m.id, m);
    }
  }
  const allValidRealMissions = Array.from(allValidMissionMap.values());

  const nextCells = state.bingo.cells.map((cell) => {
    if (cell.marked || cell.rewardClaimed || cell.eligible || !cell.autoRule) {
      return cell;
    }

    let matchKey: string | null = null;
    let matchReason: string | null = null;
    let matchBookId: string | undefined;

    switch (cell.autoRule) {
      case 'session_10min': {
        const m = realMissions.find(
          (item) =>
            item.durationMinutes >= 10 &&
            !usedKeys.has(`bingo_evt:session_10min:${item.id}`)
        );
        if (m) {
          matchKey = `bingo_evt:session_10min:${m.id}`;
          matchReason = `Sessão de ${m.durationMinutes} min concluída (${m.title})`;
          matchBookId = m.bookId;
        }
        break;
      }

      case 'session_25min': {
        const m = realMissions.find(
          (item) =>
            item.durationMinutes >= 25 &&
            !usedKeys.has(`bingo_evt:session_25min:${item.id}`)
        );
        if (m) {
          matchKey = `bingo_evt:session_25min:${m.id}`;
          matchReason = `Sessão de ${m.durationMinutes} min concluída (${m.title})`;
          matchBookId = m.bookId;
        }
        break;
      }

      case 'session_40min': {
        const m = realMissions.find(
          (item) =>
            item.durationMinutes >= 40 &&
            !usedKeys.has(`bingo_evt:session_40min:${item.id}`)
        );
        if (m) {
          matchKey = `bingo_evt:session_40min:${m.id}`;
          matchReason = `Sessão longa de ${m.durationMinutes} min concluída (${m.title})`;
          matchBookId = m.bookId;
        }
        break;
      }

      case 'session_free_reading': {
        const m = realMissions.find(
          (item) =>
            isFreeReadingMission(item) &&
            item.durationMinutes >= 10 &&
            !usedKeys.has(`bingo_evt:session_free_reading:${item.id}`)
        );
        if (m) {
          matchKey = `bingo_evt:session_free_reading:${m.id}`;
          matchReason = `Leitura Livre de ${m.durationMinutes} min concluída`;
          matchBookId = m.bookId;
        }
        break;
      }

      case 'session_roulette': {
        const m = realMissions.find(
          (item) =>
            !isFreeReadingMission(item) &&
            !usedKeys.has(`bingo_evt:session_roulette:${item.id}`)
        );
        if (m) {
          matchKey = `bingo_evt:session_roulette:${m.id}`;
          matchReason = `Missão da Roleta concluída (${m.title})`;
          matchBookId = m.bookId;
        }
        break;
      }

      case 'session_exploration': {
        const m = realMissions.find(
          (item) =>
            !isFreeReadingMission(item) &&
            item.category === 'literary_exploration' &&
            !usedKeys.has(`bingo_evt:session_exploration:${item.id}`)
        );
        if (m) {
          matchKey = `bingo_evt:session_exploration:${m.id}`;
          matchReason = `Missão de Exploração concluída (${m.title})`;
          matchBookId = m.bookId;
        }
        break;
      }

      case 'session_two_same_day': {
        const countByDay = new Map<string, ActiveMission[]>();
        for (const m of realMissions) {
          const dayKey = getLocalDateKey(new Date(m.completedAt || m.createdAt));
          if (bingoStartedDateKey && dayKey < bingoStartedDateKey) continue;
          const list = countByDay.get(dayKey) || [];
          list.push(m);
          countByDay.set(dayKey, list);
        }
        const sortedDays = Array.from(countByDay.keys()).sort();
        for (let i = sortedDays.length - 1; i >= 0; i--) {
          const dayD = sortedDays[i];
          const missionsOnDay = countByDay.get(dayD) || [];
          const candidateKey = `bingo_evt:session_two_same_day:${dayD}`;
          if (missionsOnDay.length >= 2 && !usedKeys.has(candidateKey)) {
            matchKey = candidateKey;
            matchReason = `${missionsOnDay.length} sessões registradas em ${dayD}`;
            matchBookId = missionsOnDay[0]?.bookId;
            break;
          }
        }
        break;
      }

      case 'session_two_days': {
        const daySet = new Set(
          allValidRealMissions.map((m) =>
            getLocalDateKey(new Date(m.completedAt || m.createdAt))
          )
        );
        const sortedDays = Array.from(daySet).sort();
        for (let i = sortedDays.length - 1; i >= 0; i--) {
          const dayD = sortedDays[i];
          if (bingoStartedDateKey && dayD < bingoStartedDateKey) continue;
          const prevDay = getPreviousLocalDateKey(dayD);
          const candidateKey = `bingo_evt:session_two_days:${dayD}`;
          if (daySet.has(prevDay) && !usedKeys.has(candidateKey)) {
            matchKey = candidateKey;
            matchReason = `Leituras registradas em dias consecutivos (${prevDay} e ${dayD})`;
            break;
          }
        }
        break;
      }

      case 'session_three_days': {
        const distinctDays = Array.from(
          new Set(
            realMissions
              .map((m) => getLocalDateKey(new Date(m.completedAt || m.createdAt)))
              .filter((d) => !bingoStartedDateKey || d >= bingoStartedDateKey)
          )
        ).sort();
        if (distinctDays.length >= 3) {
          const thirdDay = distinctDays[2];
          const candidateKey = `bingo_evt:session_three_days:${state.bingo.id}:${thirdDay}`;
          if (!usedKeys.has(candidateKey)) {
            matchKey = candidateKey;
            matchReason = `Leituras registradas em 3 dias diferentes (${distinctDays.slice(0, 3).join(', ')})`;
          }
        }
        break;
      }

      case 'session_total_60min': {
        const totalMinutes = realMissions.reduce(
          (sum, m) => sum + Math.max(0, Number(m.durationMinutes) || 0),
          0
        );
        if (totalMinutes >= 60) {
          const candidateKey = `bingo_evt:session_total_60min:${state.bingo.id}`;
          if (!usedKeys.has(candidateKey)) {
            matchKey = candidateKey;
            matchReason = `${totalMinutes} minutos acumulados em sessões nesta cartela`;
            matchBookId = realMissions[0]?.bookId;
          }
        }
        break;
      }

      case 'session_with_book': {
        const m = realMissions.find((item) => {
          if (!item.bookId) return false;
          if (usedKeys.has(`bingo_evt:session_with_book:${item.id}`)) {
            return false;
          }
          return state.books.some((b) => b.id === item.bookId);
        });
        if (m && m.bookId) {
          const book = state.books.find((b) => b.id === m.bookId);
          matchKey = `bingo_evt:session_with_book:${m.id}`;
          matchReason = book
            ? `Sessão concluída vinculada a "${book.title}"`
            : `Sessão concluída vinculada a um livro`;
          matchBookId = m.bookId;
        }
        break;
      }

      case 'pages_20': {
        if (hints?.sessionPageProgress) {
          const sp = hints.sessionPageProgress;
          const sessionDelta = sp.endPage - sp.startPage;
          const book = state.books.find((b) => b.id === sp.bookId);
          if (
            book &&
            book.format !== 'audiobook' &&
            !sp.isDemoMode &&
            !sp.endedEarlyWithoutReward &&
            sessionDelta >= 20
          ) {
            const candidateKey = `bingo_evt:pages_20:session:${sp.missionId}`;
            if (!usedKeys.has(candidateKey)) {
              matchKey = candidateKey;
              matchReason = `+${sessionDelta} páginas lidas na sessão em "${book.title}" (pág. ${sp.startPage} → ${sp.endPage})`;
              matchBookId = book.id;
            }
          }
        } else if (
          hints?.pageAdvance &&
          hints.pageAdvance.deltaFromMax >= 20
        ) {
          const book = state.books.find(
            (b) => b.id === hints.pageAdvance!.bookId
          );
          if (book && book.format !== 'audiobook') {
            const candidateKey = `bingo_evt:pages_20:${hints.pageAdvance.bookId}:${hints.pageAdvance.sourceTag}`;
            if (!usedKeys.has(candidateKey)) {
              matchKey = candidateKey;
              matchReason = `+${hints.pageAdvance.deltaFromMax} novas páginas avançadas em "${book.title}"`;
              matchBookId = book.id;
            }
          }
        }

        // Audiobook equivalent: 25+ min completed real session linked to an audiobook
        if (!matchKey) {
          const audioSession = realMissions.find((item) => {
            if (item.durationMinutes < 25 || !item.bookId) return false;
            if (usedKeys.has(`bingo_evt:pages_20:audio:${item.id}`)) return false;
            const b = state.books.find((book) => book.id === item.bookId);
            return b?.format === 'audiobook';
          });
          if (audioSession && audioSession.bookId) {
            const audioBook = state.books.find((b) => b.id === audioSession.bookId);
            matchKey = `bingo_evt:pages_20:audio:${audioSession.id}`;
            matchReason = `Sessão de ${audioSession.durationMinutes} min no audiolivro "${audioBook?.title || 'Audiolivro'}"`;
            matchBookId = audioSession.bookId;
          }
        }
        break;
      }

      case 'book_progress_update': {
        const isInvalidSessionUpdate =
          Boolean(hints?.sessionPageProgress?.isDemoMode) ||
          Boolean(hints?.sessionPageProgress?.endedEarlyWithoutReward);
        if (
          !isInvalidSessionUpdate &&
          hints?.pageAdvance &&
          hints.pageAdvance.deltaFromMax > 0
        ) {
          const book = state.books.find(
            (b) => b.id === hints.pageAdvance!.bookId
          );
          if (book) {
            const candidateKey = `bingo_evt:book_progress_update:${hints.pageAdvance.bookId}:${hints.pageAdvance.sourceTag}`;
            if (!usedKeys.has(candidateKey)) {
              matchKey = candidateKey;
              matchReason = `Progresso atualizado em "${book.title}" (pág. ${hints.pageAdvance.newMaxPage}/${book.totalPages})`;
              matchBookId = book.id;
            }
          }
        } else if (hints?.completedBookId) {
          const book = state.books.find((b) => b.id === hints.completedBookId);
          const candidateKey = `bingo_evt:book_progress_update:complete:${hints.completedBookId}`;
          if (book && !usedKeys.has(candidateKey)) {
            matchKey = candidateKey;
            matchReason = `Progresso concluído em "${book.title}"`;
            matchBookId = book.id;
          }
        } else {
          // Audiobook equivalent: real completed reading session linked to an audiobook
          const audioSession = realMissions.find((item) => {
            if (!item.bookId) return false;
            if (usedKeys.has(`bingo_evt:book_progress_update:audio:${item.id}`)) {
              return false;
            }
            const b = state.books.find((book) => book.id === item.bookId);
            return b?.format === 'audiobook';
          });
          if (audioSession && audioSession.bookId) {
            const audioBook = state.books.find((b) => b.id === audioSession.bookId);
            matchKey = `bingo_evt:book_progress_update:audio:${audioSession.id}`;
            matchReason = `Sessão registrada no audiolivro "${audioBook?.title || 'Audiolivro'}"`;
            matchBookId = audioSession.bookId;
          }
        }
        break;
      }

      case 'book_quarter': {
        if (hints?.pageAdvance?.crossedQuarterBook) {
          const book = state.books.find(
            (b) => b.id === hints.pageAdvance!.bookId
          );
          const candidateKey = `bingo_evt:book_quarter:${hints.pageAdvance.bookId}`;
          if (book && !usedKeys.has(candidateKey)) {
            matchKey = candidateKey;
            matchReason = `Alcançou 25% de progresso em "${book.title}"`;
            matchBookId = book.id;
          }
        } else if (hints?.completedBookId) {
          const book = state.books.find((b) => b.id === hints.completedBookId);
          const candidateKey = `bingo_evt:book_quarter:${hints.completedBookId}`;
          if (book && !usedKeys.has(candidateKey)) {
            matchKey = candidateKey;
            matchReason = `Superou 25% e concluiu "${book.title}"`;
            matchBookId = book.id;
          }
        }
        break;
      }

      case 'book_half': {
        if (hints?.pageAdvance?.crossedHalfBook) {
          const book = state.books.find(
            (b) => b.id === hints.pageAdvance!.bookId
          );
          const candidateKey = `bingo_evt:book_half:${hints.pageAdvance.bookId}`;
          if (book && !usedKeys.has(candidateKey)) {
            matchKey = candidateKey;
            matchReason = `Ultrapassou 50% de leitura em "${book.title}"`;
            matchBookId = book.id;
          }
        } else if (hints?.completedBookId) {
          const book = state.books.find((b) => b.id === hints.completedBookId);
          const candidateKey = `bingo_evt:book_half:${hints.completedBookId}`;
          if (book && !usedKeys.has(candidateKey)) {
            matchKey = candidateKey;
            matchReason = `Ultrapassou a metade e concluiu "${book.title}"`;
            matchBookId = book.id;
          }
        }
        break;
      }

      case 'book_three_quarters': {
        if (hints?.pageAdvance?.crossedThreeQuartersBook) {
          const book = state.books.find(
            (b) => b.id === hints.pageAdvance!.bookId
          );
          const candidateKey = `bingo_evt:book_three_quarters:${hints.pageAdvance.bookId}`;
          if (book && !usedKeys.has(candidateKey)) {
            matchKey = candidateKey;
            matchReason = `Alcançou 75% de progresso em "${book.title}"`;
            matchBookId = book.id;
          }
        } else if (hints?.completedBookId) {
          const book = state.books.find((b) => b.id === hints.completedBookId);
          const candidateKey = `bingo_evt:book_three_quarters:${hints.completedBookId}`;
          if (book && !usedKeys.has(candidateKey)) {
            matchKey = candidateKey;
            matchReason = `Superou 75% e concluiu "${book.title}"`;
            matchBookId = book.id;
          }
        }
        break;
      }

      case 'book_finish': {
        const finishedBook = hints?.completedBookId
          ? state.books.find(
              (b) => b.id === hints.completedBookId && !b.historicalArchive
            )
          : state.books.find(
              (b) =>
                b.status === 'completed' &&
                !b.historicalArchive &&
                b.completedAt &&
                (!bingoStartedAt || b.completedAt >= bingoStartedAt) &&
                !usedKeys.has(`bingo_evt:book_finish:${b.id}`)
            );
        if (finishedBook) {
          const candidateKey = `bingo_evt:book_finish:${finishedBook.id}`;
          if (!usedKeys.has(candidateKey)) {
            matchKey = candidateKey;
            matchReason = `Livro "${finishedBook.title}" concluído`;
            matchBookId = finishedBook.id;
          }
        }
        break;
      }

      case 'book_start': {
        const startedBook = hints?.startedBookId
          ? state.books.find((b) => b.id === hints.startedBookId)
          : state.books.find(
              (b) =>
                b.status === 'reading' &&
                b.startedAt &&
                (!bingoStartedAt || b.startedAt >= bingoStartedAt) &&
                !usedKeys.has(`bingo_evt:book_start:${b.id}`)
            );
        if (startedBook) {
          const candidateKey = `bingo_evt:book_start:${startedBook.id}`;
          if (!usedKeys.has(candidateKey)) {
            matchKey = candidateKey;
            matchReason = `Nova leitura iniciada: "${startedBook.title}"`;
            matchBookId = startedBook.id;
          }
        }
        break;
      }

      case 'book_rate': {
        if (hints?.ratedBookId) {
          const ratedBook = state.books.find(
            (b) => b.id === hints.ratedBookId && b.rating != null
          );
          if (ratedBook && ratedBook.rating != null) {
            const candidateKey = `bingo_evt:book_rate:${ratedBook.id}`;
            if (!usedKeys.has(candidateKey)) {
              matchKey = candidateKey;
              matchReason = `Livro "${ratedBook.title}" avaliado com ${ratedBook.rating} ${
                ratedBook.rating === 1 ? 'estrela' : 'estrelas'
              }`;
              matchBookId = ratedBook.id;
            }
          }
        }
        break;
      }

      case 'book_add_library': {
        if (hints?.addedBookId) {
          const addedBook = state.books.find((b) => b.id === hints.addedBookId);
          if (addedBook) {
            const candidateKey = `bingo_evt:book_add_library:${addedBook.id}`;
            if (!usedKeys.has(candidateKey)) {
              matchKey = candidateKey;
              matchReason = `Livro "${addedBook.title}" cadastrado na Biblioteca`;
              matchBookId = addedBook.id;
            }
          }
        }
        break;
      }

      case 'book_two_sessions_same_book': {
        const byBook = new Map<string, ActiveMission[]>();
        for (const m of realMissions) {
          if (!m.bookId) continue;
          if (!state.books.some((b) => b.id === m.bookId)) continue;
          const list = byBook.get(m.bookId) || [];
          list.push(m);
          byBook.set(m.bookId, list);
        }
        for (const [bId, missions] of byBook.entries()) {
          if (missions.length < 2) continue;
          const ordered = [...missions].sort((a, b) =>
            (a.completedAt || a.createdAt).localeCompare(b.completedAt || b.createdAt)
          );
          const secondMission = ordered[1];
          const candidateKey = `bingo_evt:book_two_sessions_same_book:${bId}:${secondMission.id}`;
          if (!usedKeys.has(candidateKey)) {
            const book = state.books.find((b) => b.id === bId);
            matchKey = candidateKey;
            matchReason = `2 sessões concluídas em "${book?.title || 'livro'}"`;
            matchBookId = bId;
            break;
          }
        }
        break;
      }
    }

    if (matchKey && matchReason) {
      usedKeys.add(matchKey);
      const updatedCell: BingoCell = {
        ...cell,
        eligible: true,
        eligibleAt: nowIso,
        eligibleReason: matchReason,
        eligibleEventKey: matchKey,
        bookId: cell.bookId ?? matchBookId,
      };
      newlyEligibleCells.push(updatedCell);
      return updatedCell;
    }

    return cell;
  });

  if (newlyEligibleCells.length === 0) {
    return { nextState: state, newlyEligibleCells: [] };
  }

  let nextLog = state.adventureLog;
  for (const c of newlyEligibleCells) {
    nextLog = appendLog(nextLog, {
      kind: 'bingo',
      title: `Bingo pronto para carimbar: ${c.prompt}`,
      details:
        c.eligibleReason ||
        'Abra a cartela de Bingo para carimbar e avançar nas linhas e na cartela cheia.',
      stepsDelta: 0,
    });
  }

  return {
    newlyEligibleCells,
    nextState: {
      ...state,
      bingo: {
        ...state.bingo,
        cells: nextCells,
      },
      usedBingoEventKeys: Array.from(usedKeys),
      adventureLog: nextLog,
    },
  };
}

function discoverChallengeAtLandingTile(state: GameSaveData): GameSaveData {
  const currentTile = state.board.currentTile;
  const landedTile = BOARD_TILES.find((t) => t.index === currentTile);
  if (!landedTile || landedTile.kind !== 'challenge') {
    return state;
  }

  const lapNumber = state.board.lapsCompleted + 1;
  const bingoBoardId = state.bingo.id;
  const discoveryId = `chg:${bingoBoardId}:lap_${lapNumber}:tile_${currentTile}`;

  const existingDiscoveries = state.challengeTileDiscoveries || [];
  const existing = existingDiscoveries.find((d) => d.id === discoveryId);
  if (existing) {
    // Already discovered on this tile in this lap & Bingo round -> never duplicate or spam
    return state;
  }

  const unmarkedCells = state.bingo.cells.filter(
    (c) => !c.marked && !c.rewardClaimed
  );
  if (unmarkedCells.length === 0) {
    return state;
  }

  const alreadyLinkedCellIds = new Set(
    existingDiscoveries
      .filter((d) => d.bingoBoardId === bingoBoardId)
      .map((d) => d.bingoCellId)
  );
  const freshCandidates = unmarkedCells.filter(
    (c) => !alreadyLinkedCellIds.has(c.id)
  );
  const pool = freshCandidates.length > 0 ? freshCandidates : unmarkedCells;

  const hasOpenBook = state.books.some(
    (b) => b.status === 'reading' || b.status === 'want_to_read'
  );

  // Prioritize: 1) already eligible cell, 2) context-compatible automatic cell, 3) first available
  const chosenCell =
    pool.find((c) => c.eligible) ||
    pool.find((c) =>
      hasOpenBook
        ? c.category === 'book' || c.category === 'session'
        : c.category === 'session'
    ) ||
    pool[0];

  if (!chosenCell) {
    return state;
  }

  const nowIso = new Date().toISOString();
  const discovery: ChallengeTileDiscovery = {
    id: discoveryId,
    playerId: state.profile.id,
    tileIndex: currentTile,
    lapNumber,
    bingoBoardId,
    bingoRoundNumber: state.bingo.roundNumber,
    bingoCellId: chosenCell.id,
    discoveredAt: nowIso,
    status: 'discovered',
  };

  const offer: PendingChallengeOffer = {
    discoveryId,
    tileIndex: currentTile,
    lapNumber,
    bingoBoardId,
    bingoRoundNumber: state.bingo.roundNumber,
    bingoCellId: chosenCell.id,
  };

  return {
    ...state,
    challengeTileDiscoveries: [discovery, ...existingDiscoveries].slice(0, 300),
    pendingChallengeOffer: offer,
    adventureLog: appendLog(state.adventureLog, {
      kind: 'bingo',
      title: `Casa de Desafio descoberta (Casa ${currentTile})`,
      details: `Carta bônus revelada: "${chosenCell.prompt}" (opcional).`,
      stepsDelta: 0,
      tileIndex: currentTile,
      lapNumber,
    }),
  };
}

/** Pure UI state action: saves discovered challenge for later (ZERO steps awarded). */
export function saveChallengeOfferForLater(state: GameSaveData): GameSaveData {
  if (!state.pendingChallengeOffer) return state;
  const offerId = state.pendingChallengeOffer.discoveryId;
  return {
    ...state,
    pendingChallengeOffer: null,
    challengeTileDiscoveries: (state.challengeTileDiscoveries || []).map((d) =>
      d.id === offerId && d.status !== 'stamped'
        ? { ...d, status: 'saved' as const }
        : d
    ),
  };
}

/** Pure UI state action: ignores discovered challenge without blocking progression (ZERO steps awarded). */
export function ignoreChallengeOffer(state: GameSaveData): GameSaveData {
  if (!state.pendingChallengeOffer) return state;
  const offerId = state.pendingChallengeOffer.discoveryId;
  return {
    ...state,
    pendingChallengeOffer: null,
    challengeTileDiscoveries: (state.challengeTileDiscoveries || []).map((d) =>
      d.id === offerId && d.status !== 'stamped'
        ? { ...d, status: 'ignored' as const }
        : d
    ),
  };
}

/** Pure UI state action: dismisses active challenge offer popup cleanly (ZERO steps awarded). */
export function dismissPendingChallengeOffer(state: GameSaveData): GameSaveData {
  if (!state.pendingChallengeOffer) return state;
  return {
    ...state,
    pendingChallengeOffer: null,
  };
}

export function completeActiveMissionWithReceipt(
  state: GameSaveData,
  options?: {
    earlyExitWithoutReward?: boolean;
    nowMs?: number;
    maxSegmentDeltaMs?: number;
    timeZone?: string;
  }
): { nextState: GameSaveData; receipt: MissionCompletionReceipt | null } {
  const mission = state.activeMission;
  if (!mission || mission.status === 'completed') {
    return { nextState: state, receipt: null };
  }

  const nowMs = options?.nowMs ?? Date.now();
  const isFreeReading = isFreeReadingMission(mission);
  const isDemo = Boolean(mission.isDemoMode);
  const { segmentDeltaMs, driftSuspected } = computeSafeRunningSegment(
    mission,
    nowMs,
    { maxSegmentDeltaMs: options?.maxSegmentDeltaMs }
  );
  const finalElapsed = computeMissionElapsedMs(mission, nowMs, {
    maxSegmentDeltaMs: options?.maxSegmentDeltaMs,
  });

  const opId = `complete_mission:${mission.id}`;
  if (state.processedOperationIds.includes(opId)) {
    return { nextState: state, receipt: null };
  }

  const daily = normalizeDailyProgress(state.dailyProgress);
  const dailyQuotaAvailable =
    daily.rewardedQuickMissionsCount < state.profile.dailyQuickMissionLimit;

  const isBelowMinimum = isSessionBelowMinimumDuration(finalElapsed, isDemo);

  // Guard: sessions under 10 effective minutes (or 10s in Demo Mode) NEVER record to
  // missionHistory, NEVER count toward daily streaks, and NEVER unlock/stamp Bingo cells.
  if (isBelowMinimum) {
    if (!options?.earlyExitWithoutReward) {
      return { nextState: state, receipt: null };
    }
    return {
      nextState: {
        ...state,
        activeMission: null,
      },
      receipt: null,
    };
  }

  let durationFulfilled = false;
  let eligibleMilestoneSteps = mission.rewardSteps;
  let effectiveDurationMinutes = mission.durationMinutes;
  let achievedMilestoneMinutes: number | undefined;
  let milestonesReached: number[] | undefined;

  if (isFreeReading) {
    const progress = evaluateFreeReadingProgress(finalElapsed, isDemo);
    durationFulfilled = progress.rewardSteps > 0;
    eligibleMilestoneSteps = progress.rewardSteps;
    effectiveDurationMinutes = progress.effectiveMinutes;
    achievedMilestoneMinutes = progress.achievedMilestoneMinutes;
    milestonesReached = progress.milestonesReached;
  } else {
    const targetMs = getMissionTargetMs(mission, state.profile.demoSpeedTimer);
    durationFulfilled = finalElapsed >= targetMs;
    if (!durationFulfilled) {
      const unitMs = isDemo ? 1000 : 60 * 1000;
      effectiveDurationMinutes = Math.floor(finalElapsed / unitMs);
    }
  }

  // Guard: never award steps if minimum required duration has not been fulfilled
  if (!durationFulfilled && !options?.earlyExitWithoutReward) {
    return { nextState: state, receipt: null };
  }

  const isEarlyWithoutReward = !durationFulfilled;
  const canRewardToday = isFreeReading
    ? !isEarlyWithoutReward &&
      eligibleMilestoneSteps > 0 &&
      (isDemo || dailyQuotaAvailable)
    : !isEarlyWithoutReward &&
      eligibleMilestoneSteps > 0 &&
      (isDemo || (mission.isRewardedDaily && dailyQuotaAvailable));

  const dailyLimitReached =
    !isEarlyWithoutReward &&
    eligibleMilestoneSteps > 0 &&
    !isDemo &&
    !canRewardToday;

  const stepsEarned = canRewardToday ? eligibleMilestoneSteps : 0;

  let finalIntegrity: ReadingSessionIntegrity | undefined =
    mission.sessionIntegrity;
  if (isFreeReading || finalIntegrity) {
    const prevSegments = finalIntegrity?.segments ?? [];
    const closingSegments =
      mission.status === 'running' && mission.lastResumedAtMs !== null
        ? [
            ...prevSegments,
            {
              startedAtMs: mission.lastResumedAtMs,
              endedAtMs: mission.lastResumedAtMs + segmentDeltaMs,
              durationMs: segmentDeltaMs,
            },
          ].slice(-100)
        : prevSegments;
    finalIntegrity = {
      startedAtMs:
        finalIntegrity?.startedAtMs ??
        mission.lastResumedAtMs ??
        nowMs,
      endedAtMs: nowMs,
      lastCheckpointAtMs: nowMs,
      effectiveElapsedMs: finalElapsed,
      pauseCount: finalIntegrity?.pauseCount ?? 0,
      segments: closingSegments,
      clientClockDriftSuspected:
        Boolean(finalIntegrity?.clientClockDriftSuspected) || driftSuspected,
      clockDriftEvents:
        (finalIntegrity?.clockDriftEvents ?? 0) + (driftSuspected ? 1 : 0),
      validationSource: finalIntegrity?.validationSource ?? 'client_local',
    };
  }

  const completedTimeZone = isValidIanaTimeZone(options?.timeZone)
    ? options!.timeZone
    : detectDeviceIanaTimeZone();
  const completedDateKey = formatDateKeyInTimeZone(nowMs, completedTimeZone);

  const completedMission: ActiveMission = {
    ...mission,
    mode: isFreeReading ? 'free_reading' : mission.mode ?? 'roulette',
    durationMinutes: effectiveDurationMinutes,
    status: 'completed',
    accumulatedElapsedMs: finalElapsed,
    lastResumedAtMs: null,
    completedAt: new Date(nowMs).toISOString(),
    completedTimeZone,
    completedDateKey,
    rewardSteps: stepsEarned,
    isRewardedDaily: canRewardToday && !isDemo,
    endedEarlyWithoutReward: isEarlyWithoutReward,
    ...(achievedMilestoneMinutes !== undefined
      ? { achievedMilestoneMinutes }
      : {}),
    ...(milestonesReached !== undefined ? { milestonesReached } : {}),
    ...(finalIntegrity ? { sessionIntegrity: finalIntegrity } : {}),
  };

  // Demo mode and <10 min early stops must NEVER consume real daily quota
  const nextDaily: DailyProgress = {
    dateKey: daily.dateKey,
    rewardedQuickMissionsCount:
      canRewardToday && !isDemo
        ? daily.rewardedQuickMissionsCount + 1
        : daily.rewardedQuickMissionsCount,
  };

  const prevTrophyIds = new Set(state.unlockedTrophies.map((t) => t.trophyId));

  let baseNextState: GameSaveData = {
    ...state,
    dailyProgress: nextDaily,
    activeMission: null,
    missionHistory: [completedMission, ...state.missionHistory].slice(0, 60),
  };

  if (stepsEarned > 0) {
    const rewardTitle = isFreeReading
      ? `${isDemo ? '[Demo] ' : ''}Leitura Livre (${effectiveDurationMinutes} ${
          isDemo ? 'seg' : 'min'
        } · marco ${achievedMilestoneMinutes} ${isDemo ? 'seg' : 'min'})`
      : isDemo
      ? `[Demo] Missão concluída: ${mission.title}`
      : `Missão concluída: ${mission.title}`;
    baseNextState = grantBoardReward(baseNextState, {
      operationId: opId,
      source: 'mission',
      sourceId: mission.id,
      title: rewardTitle,
      steps: stepsEarned,
    }).nextState;
  } else {
    const logTitle = isFreeReading
      ? isEarlyWithoutReward
        ? `Leitura Livre registrada (${effectiveDurationMinutes} ${
            isDemo ? 'seg' : 'min'
          })`
        : `Leitura Livre concluída (${effectiveDurationMinutes} ${
            isDemo ? 'seg' : 'min'
          })`
      : isEarlyWithoutReward
      ? `Leitura encerrada antecipadamente: ${mission.title}`
      : `Leitura livre concluída: ${mission.title}`;

    const logDetails = isFreeReading
      ? isEarlyWithoutReward
        ? 'Sessão abaixo do marco mínimo de 10 min (+0 casas · cota diária preservada).'
        : 'Sessão registrada após o limite diário de avanços rápidos (+0 casas).'
      : isEarlyWithoutReward
      ? 'Sessão encerrada antes do tempo exigido (sem avanço de casas).'
      : 'Sessão registrada após o limite diário de avanços rápidos.';

    baseNextState = evaluateTrophies({
      ...baseNextState,
      processedOperationIds: [...baseNextState.processedOperationIds, opId],
      adventureLog: appendLog(baseNextState.adventureLog, {
        kind: 'mission',
        title: logTitle,
        details: logDetails,
        stepsDelta: 0,
      }),
    });
  }

  const bingoEval = evaluateBingoEligibility(baseNextState, {
    completedMission,
  });
  let finalState = syncEpicWorkflowStates(bingoEval.nextState);

  // If the session moved the pawn onto a Challenge Tile, discover an optional Bingo bonus card (0 extra steps)
  if (stepsEarned > 0) {
    finalState = discoverChallengeAtLandingTile(finalState);
  }

  const linkedBook = mission.bookId
    ? finalState.books.find((b) => b.id === mission.bookId)
    : undefined;
  const newlyUnlockedTrophyTitles = finalState.unlockedTrophies
    .filter((t) => !prevTrophyIds.has(t.trophyId))
    .map(
      (t) =>
        TROPHY_CATALOG.find((def) => def.id === t.trophyId)?.title || t.trophyId
    );

  const receipt: MissionCompletionReceipt = {
    missionId: completedMission.id,
    missionMode: isFreeReading ? 'free_reading' : 'roulette',
    missionTitle: completedMission.title,
    category: completedMission.category,
    elapsedMs: finalElapsed,
    stepsEarned,
    ...(achievedMilestoneMinutes !== undefined
      ? { achievedMilestoneMinutes }
      : {}),
    ...(milestonesReached !== undefined ? { milestonesReached } : {}),
    dailyLimitReached,
    clockDriftSuspected: Boolean(finalIntegrity?.clientClockDriftSuspected),
    endedEarlyWithoutReward: isEarlyWithoutReward,
    isDemoMode: isDemo,
    bookId: linkedBook?.id,
    bookTitle: linkedBook?.title,
    bookAuthor: linkedBook?.author,
    bookFormat: linkedBook?.format ?? 'book',
    previousPage: linkedBook?.currentPage,
    totalPages: linkedBook?.totalPages,
    pageUpdateSubmitted: false,
    newlyEligibleBingoPrompts: bingoEval.newlyEligibleCells.map((c) => c.prompt),
    newlyUnlockedTrophyTitles,
  };

  return { nextState: finalState, receipt };
}

export function completeActiveMission(
  state: GameSaveData,
  options?: {
    earlyExitWithoutReward?: boolean;
    nowMs?: number;
    maxSegmentDeltaMs?: number;
    timeZone?: string;
  }
): GameSaveData {
  return completeActiveMissionWithReceipt(state, options).nextState;
}

export function applyPostMissionBookPage(
  state: GameSaveData,
  params: { missionId: string; bookId: string; newPage: number }
): {
  nextState: GameSaveData;
  updated: boolean;
  reachedLastPage: boolean;
  newlyEligibleBingoPrompts: string[];
} {
  const { missionId, bookId, newPage } = params;
  const opId = `post_mission_page:${missionId}`;

  // Guard: never duplicate progress or mutate rewards if re-submitted
  if (state.processedOperationIds.includes(opId)) {
    return {
      nextState: state,
      updated: false,
      reachedLastPage: false,
      newlyEligibleBingoPrompts: [],
    };
  }

  const book = state.books.find((b) => b.id === bookId);
  if (!book || book.completionRewardClaimed) {
    return {
      nextState: {
        ...state,
        processedOperationIds: [...state.processedOperationIds, opId],
      },
      updated: false,
      reachedLastPage: false,
      newlyEligibleBingoPrompts: [],
    };
  }

  const clampedPage = Math.min(
    book.totalPages,
    Math.max(0, Math.round(Number(newPage) || 0))
  );
  const prevMax = book.maxPageReached ?? book.currentPage;
  const deltaFromMax = Math.max(0, clampedPage - prevMax);
  const newMaxPage = Math.max(prevMax, clampedPage);
  const crossedQuarterBook =
    book.totalPages > 0 &&
    prevMax < book.totalPages * 0.25 &&
    clampedPage >= book.totalPages * 0.25;
  const crossedHalfBook =
    book.totalPages > 0 &&
    prevMax < book.totalPages / 2 &&
    clampedPage >= book.totalPages / 2;
  const crossedThreeQuartersBook =
    book.totalPages > 0 &&
    prevMax < book.totalPages * 0.75 &&
    clampedPage >= book.totalPages * 0.75;

  const nextBooks = state.books.map((b) =>
    b.id === bookId
      ? {
          ...b,
          currentPage: clampedPage,
          maxPageReached: newMaxPage,
          updatedAt: new Date().toISOString(),
        }
      : b
  );

  const preBingoState: GameSaveData = {
    ...state,
    books: nextBooks,
    processedOperationIds: [...state.processedOperationIds, opId],
    adventureLog: appendLog(state.adventureLog, {
      kind: 'book',
      title: `Marcador atualizado: ${book.title}`,
      details: `Progresso atualizado para página ${clampedPage} de ${book.totalPages} após a sessão.`,
      stepsDelta: 0,
    }),
  };

  const relatedMission = state.missionHistory.find((m) => m.id === missionId);
  const sessionStartPage =
    relatedMission?.startBookPage !== undefined
      ? relatedMission.startBookPage
      : book.currentPage;

  const bingoEval = evaluateBingoEligibility(preBingoState, {
    pageAdvance: {
      bookId,
      deltaFromMax,
      newMaxPage,
      crossedQuarterBook,
      crossedHalfBook,
      crossedThreeQuartersBook,
      sourceTag: `mission:${missionId}`,
    },
    sessionPageProgress: {
      missionId,
      bookId,
      startPage: sessionStartPage,
      endPage: clampedPage,
      isDemoMode: Boolean(relatedMission?.isDemoMode),
      endedEarlyWithoutReward: Boolean(relatedMission?.endedEarlyWithoutReward),
    },
  });

  return {
    nextState: syncEpicWorkflowStates(bingoEval.nextState),
    updated: true,
    reachedLastPage: clampedPage >= book.totalPages,
    newlyEligibleBingoPrompts: bingoEval.newlyEligibleCells.map((c) => c.prompt),
  };
}

export function dismissBoardEvent(
  state: GameSaveData,
  eventId?: string
): GameSaveData {
  if (state.board.pendingEvents.length === 0) return state;
  const remaining = eventId
    ? state.board.pendingEvents.filter((e) => e.id !== eventId)
    : state.board.pendingEvents.slice(1);
  return {
    ...state,
    board: {
      ...state.board,
      pendingEvents: remaining,
    },
  };
}

export function getVisualTargetForBoard(board: BoardState): number {
  if (board.pendingEvents.length > 0) {
    return board.pendingEvents[0].tileIndex;
  }
  return board.currentTile;
}

export function buildBoardAnimationSteps(
  fromTile: number,
  toTile: number
): number[] {
  const safeFrom = Math.min(GAME_CONFIG.boardLength, Math.max(1, fromTile));
  const safeTo = Math.min(GAME_CONFIG.boardLength, Math.max(1, toTile));
  if (safeFrom === safeTo) return [];

  const path: number[] = [];
  let cursor = safeFrom;
  let guard = 0;
  while (cursor !== safeTo && guard < GAME_CONFIG.boardLength) {
    cursor = cursor >= GAME_CONFIG.boardLength ? 1 : cursor + 1;
    path.push(cursor);
    guard += 1;
  }
  return path;
}

export function reconstructBoardAnimationWaypoints(
  board: BoardState,
  startTile?: number
): { targetTile: number; event?: SpecialEventNotice }[] {
  const waypoints: { targetTile: number; event?: SpecialEventNotice }[] = [];
  let cursor = startTile ?? board.previousTile;

  for (const evt of board.pendingEvents) {
    waypoints.push({ targetTile: evt.tileIndex, event: evt });
    cursor = evt.tileIndex;
  }

  if (cursor !== board.currentTile || waypoints.length === 0) {
    waypoints.push({ targetTile: board.currentTile });
  }

  return waypoints;
}

export const MAX_BOOK_COVER_URL_LENGTH = 500;
export const MAX_BOOK_TITLE_LENGTH = 140;
export const MAX_BOOK_AUTHOR_LENGTH = 100;
export const MAX_BOOK_GENRE_LENGTH = 60;
export const MAX_BOOK_REWARD_LENGTH = 140;

export interface BookCoverUrlValidationResult {
  valid: boolean;
  normalized: string | null;
  error?: string;
}

/**
 * Validates optional custom book cover URLs.
 * Allows empty/null (falls back to illustrated Lendora cover), requires strict HTTPS,
 * blocks Base64 data URLs and javascript:/http: schemes, and enforces max 500 chars.
 */
export function validateBookCoverUrl(
  raw: string | null | undefined
): BookCoverUrlValidationResult {
  if (raw === null || raw === undefined) {
    return { valid: true, normalized: null };
  }
  if (typeof raw !== 'string') {
    return {
      valid: false,
      normalized: null,
      error: 'Informe um endereço HTTPS válido para a capa.',
    };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, normalized: null };
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:')) {
    return {
      valid: false,
      normalized: null,
      error:
        'Imagens em Base64 não são aceitas. Use o endereço HTTPS direto de uma capa.',
    };
  }
  if (lower.startsWith('javascript:') || lower.startsWith('blob:') || lower.startsWith('file:')) {
    return {
      valid: false,
      normalized: null,
      error: 'Endereço não permitido. Utilize uma URL HTTPS válida.',
    };
  }
  if (!lower.startsWith('https://')) {
    return {
      valid: false,
      normalized: null,
      error: 'A URL da capa precisa começar com https://.',
    };
  }
  if (trimmed.length > MAX_BOOK_COVER_URL_LENGTH) {
    return {
      valid: false,
      normalized: null,
      error: `A URL da capa excede o limite de ${MAX_BOOK_COVER_URL_LENGTH} caracteres.`,
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname || !parsed.hostname.includes('.')) {
      return {
        valid: false,
        normalized: null,
        error: 'Endereço HTTPS inválido. Verifique o link da imagem.',
      };
    }
    return { valid: true, normalized: trimmed };
  } catch {
    return {
      valid: false,
      normalized: null,
      error: 'Endereço HTTPS inválido. Verifique o link da imagem.',
    };
  }
}

export function normalizeBookRating(raw: unknown): BookRating | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 5) {
    return raw as BookRating;
  }
  return null;
}

export interface BookHistorySummary {
  linkedSessions: ActiveMission[];
  activeLinkedSession: ActiveMission | null;
  totalEffectiveMinutes: number;
  totalSessionSteps: number;
  linkedEpics: EpicMission[];
  personalRewardRecord: PersonalRewardRecord | null;
  rewardLedgerEntries: RewardLedgerEntry[];
  relatedLogEntries: AdventureLogEntry[];
}

export function computeBookHistorySummary(
  state: Pick<
    GameSaveData,
    | 'books'
    | 'missionHistory'
    | 'activeMission'
    | 'epicMissions'
    | 'personalRewards'
    | 'rewardLedger'
    | 'adventureLog'
  >,
  bookId: string
): BookHistorySummary {
  const book = state.books.find((b) => b.id === bookId);
  const linkedSessions = state.missionHistory.filter(
    (m) => m.bookId === bookId && m.status === 'completed'
  );
  const activeLinkedSession =
    state.activeMission && state.activeMission.bookId === bookId
      ? state.activeMission
      : null;

  let totalEffectiveMinutes = 0;
  let totalSessionSteps = 0;
  for (const session of linkedSessions) {
    if (!session.isDemoMode) {
      totalEffectiveMinutes += Math.max(
        0,
        session.sessionIntegrity
          ? Math.round(session.sessionIntegrity.effectiveElapsedMs / 60_000)
          : session.durationMinutes
      );
    }
    totalSessionSteps += Math.max(0, session.rewardSteps || 0);
  }

  const linkedEpics = state.epicMissions.filter(
    (em) => em.bookId === bookId || (book?.epicMissionId && em.id === book.epicMissionId)
  );
  const personalRewardRecord =
    state.personalRewards.find((r) => r.bookId === bookId) ?? null;

  const linkedEpicIds = new Set(linkedEpics.map((e) => e.id));
  const linkedSessionIds = new Set(linkedSessions.map((s) => s.id));
  const rewardLedgerEntries = state.rewardLedger.filter(
    (entry) =>
      entry.sourceId === bookId ||
      linkedEpicIds.has(entry.sourceId) ||
      linkedSessionIds.has(entry.sourceId)
  );

  const normalizedTitle = book?.title.trim().toLowerCase() ?? '';
  const relatedLogEntries = normalizedTitle
    ? state.adventureLog
        .filter(
          (log) =>
            log.title.toLowerCase().includes(normalizedTitle) ||
            log.details.toLowerCase().includes(normalizedTitle)
        )
        .slice(0, 15)
    : [];

  return {
    linkedSessions,
    activeLinkedSession,
    totalEffectiveMinutes,
    totalSessionSteps,
    linkedEpics,
    personalRewardRecord,
    rewardLedgerEntries,
    relatedLogEntries,
  };
}

export function addBook(
  state: GameSaveData,
  input: {
    title: string;
    author: string;
    genre: string;
    totalPages: number;
    status: BookStatus;
    personalReward: string;
    epicMissionId?: string;
    format?: BookFormat;
    coverUrl?: string | null;
    rating?: BookRating | null;
    sharedWithClub?: boolean;
  }
): GameSaveData {
  if (isReadingModeLocked(state)) return state;
  const now = new Date().toISOString();
  const bookId = generateId('book');
  const isHistoricalCompleted = input.status === 'completed';
  const trimmedReward = isHistoricalCompleted
    ? ''
    : input.personalReward.trim().slice(0, MAX_BOOK_REWARD_LENGTH);
  const normalizedPages = Math.min(10000, Math.max(1, Math.round(input.totalPages || 150)));
  const coverCheck = validateBookCoverUrl(input.coverUrl);
  const normalizedRating = normalizeBookRating(input.rating);

  const newBook: Book = {
    id: bookId,
    title: input.title.trim().slice(0, MAX_BOOK_TITLE_LENGTH),
    author: (input.author.trim() || 'Autor desconhecido').slice(0, MAX_BOOK_AUTHOR_LENGTH),
    genre: (input.genre.trim() || 'Literatura').slice(0, MAX_BOOK_GENRE_LENGTH),
    totalPages: normalizedPages,
    currentPage: isHistoricalCompleted ? normalizedPages : 0,
    maxPageReached: isHistoricalCompleted ? normalizedPages : 0,
    format: input.format === 'audiobook' ? 'audiobook' : 'book',
    status: isHistoricalCompleted ? 'completed' : input.status,
    personalReward: trimmedReward,
    completionRewardClaimed: false,
    epicMissionId: isHistoricalCompleted ? undefined : input.epicMissionId,
    epicRewardClaimed: false,
    coverUrl: coverCheck.valid ? coverCheck.normalized : null,
    rating: normalizedRating,
    sharedWithClub: Boolean(input.sharedWithClub),
    ...(isHistoricalCompleted ? { historicalArchive: true } : {}),
    createdAt: now,
    updatedAt: now,
    startedAt: input.status === 'reading' ? now : undefined,
    completedAt: isHistoricalCompleted ? now : undefined,
  };

  let personalRewards = [...state.personalRewards];
  if (trimmedReward && !isHistoricalCompleted) {
    personalRewards = [
      {
        id: generateId('rew'),
        title: trimmedReward,
        bookId,
        bookTitle: newBook.title,
        unlocked: false,
        claimed: false,
        isPrivate: true,
      },
      ...personalRewards,
    ];
  }

  let epicMissions = state.epicMissions;
  if (input.epicMissionId && !isHistoricalCompleted) {
    epicMissions = state.epicMissions.map((em) =>
      em.id === input.epicMissionId
        ? {
            ...em,
            bookId,
            acceptedAt: em.acceptedAt || now,
            linkedAt: now,
            baselineBookPage: 0,
            workflowState: 'in_progress' as const,
          }
        : em
    );
  }

  let nextState: GameSaveData = {
    ...state,
    books: [newBook, ...state.books],
    personalRewards,
    epicMissions,
    adventureLog: appendLog(state.adventureLog, {
      kind: 'book',
      title: isHistoricalCompleted
        ? `Livro já lido adicionado ao acervo: ${newBook.title}`
        : `Novo livro na estante: ${newBook.title}`,
      details: isHistoricalCompleted
        ? `${newBook.author} · ${
            newBook.format === 'audiobook'
              ? 'Audiolivro'
              : `${newBook.totalPages} páginas`
          } · Acervo histórico (sem pontuação).`
        : `${newBook.author} · ${
            newBook.format === 'audiobook'
              ? 'Audiolivro'
              : `${newBook.totalPages} páginas`
          }.`,
      stepsDelta: 0,
    }),
  };

  // Critical gamification rule: books added directly as "Lido" enter the historical shelf archive
  // with ZERO coins, XP, board steps, trophies, reading mission credit, celebrations, or bingo stamps.
  if (isHistoricalCompleted) {
    return nextState;
  }

  nextState = evaluateBingoEligibility(nextState, {
    addedBookId: bookId,
    startedBookId: newBook.status === 'reading' ? bookId : undefined,
    ratedBookId: newBook.rating != null ? bookId : undefined,
  }).nextState;

  return syncEpicWorkflowStates(nextState);
}

export function updateBook(
  state: GameSaveData,
  bookId: string,
  patch: Partial<
    Pick<
      Book,
      | 'title'
      | 'author'
      | 'genre'
      | 'totalPages'
      | 'currentPage'
      | 'format'
      | 'status'
      | 'personalReward'
      | 'coverUrl'
      | 'rating'
      | 'sharedWithClub'
    >
  >
): GameSaveData {
  if (isReadingModeLocked(state)) return state;
  const target = state.books.find((b) => b.id === bookId);
  if (!target) return state;

  const now = new Date().toISOString();
  const nextTitle =
    patch.title !== undefined && patch.title.trim()
      ? patch.title.trim().slice(0, MAX_BOOK_TITLE_LENGTH)
      : target.title;
  const nextAuthor =
    patch.author !== undefined
      ? (patch.author.trim() || 'Autor desconhecido').slice(0, MAX_BOOK_AUTHOR_LENGTH)
      : target.author;
  const nextGenre =
    patch.genre !== undefined
      ? (patch.genre.trim() || 'Literatura').slice(0, MAX_BOOK_GENRE_LENGTH)
      : target.genre;
  const nextPersonalReward =
    patch.personalReward !== undefined
      ? patch.personalReward.trim().slice(0, MAX_BOOK_REWARD_LENGTH)
      : target.personalReward;

  // Validate coverUrl when provided; invalid URLs are ignored safely without corrupting existing cover
  let nextCoverUrl = target.coverUrl ?? null;
  if (patch.coverUrl !== undefined) {
    const coverCheck = validateBookCoverUrl(patch.coverUrl);
    if (coverCheck.valid) {
      nextCoverUrl = coverCheck.normalized;
    }
  }

  // Personal 1-5 star rating (null clears rating; purely personal, never triggers rewards)
  const nextRating =
    patch.rating !== undefined
      ? normalizeBookRating(patch.rating)
      : normalizeBookRating(target.rating);

  // Total pages may be corrected on both active and completed books without reverting or duplicating +6 rewards
  const requestedTotalPages =
    patch.totalPages !== undefined && Number.isFinite(Number(patch.totalPages))
      ? Math.min(10000, Math.max(1, Math.round(Number(patch.totalPages))))
      : target.totalPages;
  const totalPages = requestedTotalPages;

  const isLockedCompleted = Boolean(
    target.completionRewardClaimed || target.historicalArchive
  );
  const currentPage = isLockedCompleted
    ? totalPages
    : Math.min(totalPages, Math.max(0, Math.round(patch.currentPage ?? target.currentPage)));
  const nextStatus = isLockedCompleted
    ? 'completed'
    : patch.status ?? target.status;
  const prevMax = target.maxPageReached ?? target.currentPage;
  const newMaxPage = isLockedCompleted
    ? Math.max(prevMax, totalPages)
    : Math.min(totalPages, Math.max(prevMax, currentPage));
  const deltaFromMax = isLockedCompleted
    ? 0
    : Math.max(0, currentPage - prevMax);
  const crossedQuarterBook =
    !isLockedCompleted &&
    totalPages > 0 &&
    prevMax < totalPages * 0.25 &&
    currentPage >= totalPages * 0.25;
  const crossedHalfBook =
    !isLockedCompleted &&
    totalPages > 0 &&
    prevMax < totalPages / 2 &&
    currentPage >= totalPages / 2;
  const crossedThreeQuartersBook =
    !isLockedCompleted &&
    totalPages > 0 &&
    prevMax < totalPages * 0.75 &&
    currentPage >= totalPages * 0.75;
  const becameReading =
    !isLockedCompleted &&
    nextStatus === 'reading' &&
    !target.startedAt &&
    target.status !== 'reading';
  const ratedBookNow =
    !target.historicalArchive &&
    patch.rating !== undefined &&
    nextRating != null &&
    nextRating !== normalizeBookRating(target.rating);

  const nextBooks = state.books.map((b) => {
    if (b.id !== bookId) return b;
    return {
      ...b,
      title: nextTitle,
      author: nextAuthor,
      genre: nextGenre,
      personalReward: target.historicalArchive ? '' : nextPersonalReward,
      coverUrl: nextCoverUrl,
      rating: nextRating,
      sharedWithClub:
        patch.sharedWithClub !== undefined
          ? Boolean(patch.sharedWithClub)
          : Boolean(b.sharedWithClub),
      totalPages,
      currentPage,
      maxPageReached: newMaxPage,
      format:
        patch.format !== undefined
          ? patch.format === 'audiobook'
            ? 'audiobook'
            : 'book'
          : b.format ?? 'book',
      status:
        nextStatus === 'completed' && !b.completionRewardClaimed && !b.historicalArchive
          ? b.status
          : nextStatus,
      startedAt:
        nextStatus === 'reading' && !b.startedAt
          ? now
          : b.startedAt,
      updatedAt: now,
    };
  });

  // Always keep personalRewards synchronized with both bookTitle and personalReward text
  let personalRewards = [...state.personalRewards];
  const existingReward = personalRewards.find((r) => r.bookId === bookId);
  if (patch.personalReward !== undefined) {
    const trimmed = nextPersonalReward;
    if (existingReward) {
      personalRewards = trimmed
        ? personalRewards.map((r) =>
            r.bookId === bookId
              ? { ...r, title: trimmed, bookTitle: nextTitle }
              : r
          )
        : personalRewards.filter((r) => r.bookId !== bookId);
    } else if (trimmed) {
      personalRewards = [
        {
          id: generateId('rew'),
          title: trimmed,
          bookId,
          bookTitle: nextTitle,
          unlocked: target.completionRewardClaimed,
          claimed: false,
          unlockedAt: target.completionRewardClaimed ? now : undefined,
          isPrivate: true,
        },
        ...personalRewards,
      ];
    }
  } else if (patch.title !== undefined && existingReward) {
    personalRewards = personalRewards.map((r) =>
      r.bookId === bookId ? { ...r, bookTitle: nextTitle } : r
    );
  }

  let updatedState: GameSaveData = {
    ...state,
    books: nextBooks,
    personalRewards,
  };

  if (nextStatus === 'completed' && !isLockedCompleted) {
    return completeBook(updatedState, bookId);
  }

  if (
    deltaFromMax > 0 ||
    crossedQuarterBook ||
    crossedHalfBook ||
    crossedThreeQuartersBook ||
    becameReading ||
    ratedBookNow
  ) {
    updatedState = evaluateBingoEligibility(updatedState, {
      startedBookId: becameReading ? bookId : undefined,
      ratedBookId: ratedBookNow ? bookId : undefined,
      pageAdvance:
        deltaFromMax > 0 ||
        crossedQuarterBook ||
        crossedHalfBook ||
        crossedThreeQuartersBook
          ? {
              bookId,
              deltaFromMax,
              newMaxPage,
              crossedQuarterBook,
              crossedHalfBook,
              crossedThreeQuartersBook,
              sourceTag: `lib:${newMaxPage}`,
            }
          : undefined,
    }).nextState;
  }

  return syncEpicWorkflowStates(updatedState);
}

export function completeBookWithDetails(
  state: GameSaveData,
  bookId: string
): { nextState: GameSaveData; celebration: BookCompletionCelebration | null } {
  if (isReadingModeLocked(state)) {
    return { nextState: state, celebration: null };
  }
  const book = state.books.find((b) => b.id === bookId);
  if (!book) return { nextState: state, celebration: null };

  const opId = `complete_book:${bookId}`;
  if (
    book.historicalArchive ||
    book.completionRewardClaimed ||
    state.processedOperationIds.includes(opId) ||
    state.rewardLedger.some((r) => r.operationId === opId)
  ) {
    return { nextState: state, celebration: null };
  }

  const now = new Date().toISOString();
  const steps = GAME_CONFIG.bookRewards.completionSteps;
  const prevTrophyIds = new Set(state.unlockedTrophies.map((t) => t.trophyId));
  const prevMax = book.maxPageReached ?? book.currentPage;
  const crossedQuarter =
    book.totalPages > 0 && prevMax < book.totalPages * 0.25;
  const crossedHalf =
    book.totalPages > 0 && prevMax < book.totalPages / 2;
  const crossedThreeQuarters =
    book.totalPages > 0 && prevMax < book.totalPages * 0.75;

  const nextBooks = state.books.map((b) =>
    b.id === bookId
      ? {
          ...b,
          status: 'completed' as BookStatus,
          currentPage: b.totalPages,
          maxPageReached: b.totalPages,
          completionRewardClaimed: true,
          completedAt: now,
          updatedAt: now,
        }
      : b
  );

  const nextPersonalRewards = state.personalRewards.map((r) =>
    r.bookId === bookId
      ? { ...r, unlocked: true, unlockedAt: r.unlockedAt || now }
      : r
  );

  const preRewardState: GameSaveData = {
    ...state,
    books: nextBooks,
    personalRewards: nextPersonalRewards,
  };

  let workingState = grantBoardReward(preRewardState, {
    operationId: opId,
    source: 'book',
    sourceId: bookId,
    title: `Livro concluído: ${book.title}`,
    steps,
  }).nextState;

  workingState = syncEpicWorkflowStates(workingState);

  // Check linked active epic mission:
  // - Pure objective epics that just became eligible auto-complete cleanly (+2)
  // - Subjective/hybrid epics become 'eligible' for explicit confirmation & justification
  let epicTitle: string | undefined;
  let epicStepsAwarded = 0;
  const newlyEligibleEpicTitles: string[] = [];
  const linkedActiveEpic = workingState.epicMissions.find(
    (em) => em.status === 'active' && em.bookId === bookId
  );

  if (linkedActiveEpic && !book.epicRewardClaimed) {
    const evalRes = evaluateEpicEligibility(
      linkedActiveEpic,
      workingState.books,
      workingState.missionHistory
    );
    if (
      evalRes.workflowState === 'eligible' &&
      !evalRes.requiresSubjectiveValidation
    ) {
      const stepsBeforeEpic = workingState.board.totalSteps;
      const epicRes = completeEpicMission(
        workingState,
        linkedActiveEpic.id,
        bookId
      );
      workingState = epicRes.nextState;
      epicStepsAwarded = workingState.board.totalSteps - stepsBeforeEpic;
      if (epicStepsAwarded > 0) {
        epicTitle = linkedActiveEpic.title;
      }
    } else if (evalRes.workflowState === 'eligible') {
      newlyEligibleEpicTitles.push(linkedActiveEpic.title);
    }
  } else if (book.epicRewardClaimed && book.epicMissionId) {
    epicTitle = workingState.epicMissions.find(
      (em) => em.id === book.epicMissionId
    )?.title;
  }

  const bingoEval = evaluateBingoEligibility(workingState, {
    completedBookId: bookId,
    pageAdvance:
      crossedQuarter || crossedHalf || crossedThreeQuarters
        ? {
            bookId,
            deltaFromMax: Math.max(0, book.totalPages - prevMax),
            newMaxPage: book.totalPages,
            crossedQuarterBook: crossedQuarter,
            crossedHalfBook: crossedHalf,
            crossedThreeQuartersBook: crossedThreeQuarters,
            sourceTag: `complete:${bookId}`,
          }
        : undefined,
  });
  workingState = bingoEval.nextState;

  const unlockedPersonalRewards = workingState.personalRewards
    .filter((r) => r.bookId === bookId && r.unlocked)
    .map((r) => ({ id: r.id, title: r.title }));

  // Record unlocked personal reward(s) visually on the journey at the reached tile (zero extra steps)
  if (unlockedPersonalRewards.length > 0) {
    const rewardTile = workingState.board.currentTile;
    const rewardLap = workingState.board.lapsCompleted + 1;
    let nextAchievements = [...(workingState.journeyAchievements || [])];
    let nextLog = workingState.adventureLog;

    for (const pr of workingState.personalRewards.filter(
      (r) => r.bookId === bookId && r.unlocked
    )) {
      const achId = `ach:personal_reward:${pr.id}`;
      nextAchievements = upsertJourneyAchievement(nextAchievements, {
        id: achId,
        playerId: workingState.profile.id,
        kind: 'personal_reward',
        sourceId: pr.id,
        title: pr.title,
        description: `Recompensa pessoal desbloqueada ao concluir "${book.title}".`,
        tileIndex: rewardTile,
        lapNumber: rewardLap,
        unlockedAt: pr.unlockedAt || now,
        routeVersion: BOARD_ROUTE_VERSION_EXPEDITION,
        isPrivate: pr.isPrivate ?? true,
        bookId: book.id,
        bookTitle: book.title,
        conditionLabel: `Livro concluído: ${book.title}`,
      });
      nextLog = appendLog(nextLog, {
        kind: 'book',
        title: 'Recompensa pessoal desbloqueada',
        details: `Prêmio vinculado a "${book.title}" disponível na Casa ${rewardTile}.`,
        stepsDelta: 0,
        tileIndex: rewardTile,
        lapNumber: rewardLap,
        achievementId: achId,
      });
    }

    workingState = {
      ...workingState,
      journeyAchievements: nextAchievements,
      adventureLog: nextLog,
    };
  }

  const unlockedTrophies = workingState.unlockedTrophies
    .filter((t) => !prevTrophyIds.has(t.trophyId))
    .map((t) => ({
      id: t.trophyId,
      title:
        TROPHY_CATALOG.find((def) => def.id === t.trophyId)?.title ||
        t.trophyId,
    }));

  const celebration: BookCompletionCelebration = {
    bookId,
    bookTitle: book.title,
    bookAuthor: book.author,
    bookSteps: steps,
    epicTitle,
    epicStepsAwarded,
    newlyEligibleEpicTitles,
    newlyEligibleBingoPrompts: bingoEval.newlyEligibleCells.map((c) => c.prompt),
    unlockedPersonalRewards,
    unlockedTrophies,
  };

  return { nextState: workingState, celebration };
}

export function completeBook(state: GameSaveData, bookId: string): GameSaveData {
  return completeBookWithDetails(state, bookId).nextState;
}

export function deleteBook(state: GameSaveData, bookId: string): GameSaveData {
  if (isReadingModeLocked(state)) return state;
  const target = state.books.find((b) => b.id === bookId);
  // Protect completed / epic-rewarded books from deletion so history & rewards remain auditable
  if (!target || target.completionRewardClaimed || target.epicRewardClaimed) {
    return state;
  }

  return syncEpicWorkflowStates({
    ...state,
    books: state.books.filter((b) => b.id !== bookId),
    personalRewards: state.personalRewards.filter((r) => r.bookId !== bookId),
    epicMissions: state.epicMissions.map((em) =>
      em.bookId === bookId && em.status === 'active'
        ? {
            ...em,
            bookId: undefined,
            workflowState:
              em.workflowState === 'offered' ? 'offered' : 'accepted',
          }
        : em
    ),
    activeMission:
      state.activeMission?.bookId === bookId
        ? { ...state.activeMission, bookId: undefined }
        : state.activeMission,
  });
}

export interface EpicEligibilityEvaluation {
  workflowState: EpicWorkflowState;
  objectiveMet: boolean;
  requiresSubjectiveValidation: boolean;
  canComplete: boolean;
  missingReason?: string;
  progressLabel: string;
  progressPercent: number;
}

export function getEpicWorkflowLabel(workflowState: EpicWorkflowState): string {
  switch (workflowState) {
    case 'offered':
      return 'Oferecida';
    case 'accepted':
      return 'Aceita';
    case 'linked':
      return 'Vinculada';
    case 'in_progress':
      return 'Em andamento';
    case 'eligible':
      return 'Elegível para validação';
    case 'completed':
      return 'Concluída';
    case 'cancelled':
      return 'Cancelada';
  }
}

export function evaluateEpicEligibility(
  epic: EpicMission,
  books: Book[],
  missionHistory: ActiveMission[] = []
): EpicEligibilityEvaluation {
  if (epic.status === 'completed' || epic.workflowState === 'completed') {
    return {
      workflowState: 'completed',
      objectiveMet: true,
      requiresSubjectiveValidation: false,
      canComplete: false,
      progressLabel: 'Concluída (+2 casas)',
      progressPercent: 100,
    };
  }
  if (epic.status === 'discarded' || epic.workflowState === 'cancelled') {
    return {
      workflowState: 'cancelled',
      objectiveMet: false,
      requiresSubjectiveValidation: false,
      canComplete: false,
      progressLabel: 'Cancelada',
      progressPercent: 0,
    };
  }

  const meta = findEpicTemplateMeta(epic);
  const validationType = epic.validationType ?? meta?.validationType ?? 'subjective';
  const requiresBookCompletion =
    epic.requiresBookCompletion ??
    meta?.requiresBookCompletion ??
    epic.mode === 'next_book';
  const objectiveRule = epic.objectiveRule ?? meta?.objectiveRule;
  const requiresSubjectiveValidation =
    validationType === 'subjective' || validationType === 'hybrid';

  if (epic.workflowState === 'offered') {
    return {
      workflowState: 'offered',
      objectiveMet: false,
      requiresSubjectiveValidation,
      canComplete: false,
      missingReason:
        'Aceite esta carta épica para reservá-la antes de iniciar ou validar.',
      progressLabel: 'Carta sorteada · aguardando aceite',
      progressPercent: 0,
    };
  }

  if (!epic.bookId) {
    return {
      workflowState: 'accepted',
      objectiveMet: false,
      requiresSubjectiveValidation,
      canComplete: false,
      missingReason:
        'Vincule um livro da Biblioteca a esta carta para iniciar o desafio.',
      progressLabel: 'Aceita · aguardando livro vinculado',
      progressPercent: 0,
    };
  }

  const book = books.find((b) => b.id === epic.bookId);
  if (!book) {
    return {
      workflowState: 'accepted',
      objectiveMet: false,
      requiresSubjectiveValidation,
      canComplete: false,
      missingReason: 'Livro vinculado não encontrado na Biblioteca.',
      progressLabel: 'Livro não encontrado',
      progressPercent: 0,
    };
  }

  if (book.epicRewardClaimed) {
    return {
      workflowState: 'in_progress',
      objectiveMet: false,
      requiresSubjectiveValidation,
      canComplete: false,
      missingReason:
        'Cada livro pode receber no máximo 1 recompensa de missão épica.',
      progressLabel: 'Livro já recompensado em outra carta',
      progressPercent: 0,
    };
  }

  const isBookCompleted =
    book.status === 'completed' && book.completionRewardClaimed;
  const baseline = epic.baselineBookPage ?? 0;
  const pagePct =
    book.format === 'audiobook'
      ? isBookCompleted
        ? 100
        : 30
      : Math.min(
          100,
          Math.round((book.currentPage / Math.max(1, book.totalPages)) * 100)
        );

  if (objectiveRule === 'short_book_under_200') {
    if (book.format === 'audiobook' || book.totalPages >= 200) {
      return {
        workflowState: 'in_progress',
        objectiveMet: false,
        requiresSubjectiveValidation,
        canComplete: false,
        missingReason: `Esta carta exige livro físico/e-book com menos de 200 páginas (o livro atual possui ${book.totalPages} páginas).`,
        progressLabel: `Incompatível (${book.totalPages} págs. · limite 199)`,
        progressPercent: 0,
      };
    }
    if (!isBookCompleted) {
      return {
        workflowState: 'in_progress',
        objectiveMet: false,
        requiresSubjectiveValidation,
        canComplete: false,
        missingReason: `Conclua "${book.title}" na Biblioteca para validar esta missão épica.`,
        progressLabel: `${book.currentPage}/${book.totalPages} págs. · aguarda conclusão`,
        progressPercent: Math.min(95, pagePct),
      };
    }
    return {
      workflowState: 'eligible',
      objectiveMet: true,
      requiresSubjectiveValidation,
      canComplete: true,
      progressLabel: `Critério objetivo cumprido (${book.totalPages} págs. concluídas)`,
      progressPercent: 100,
    };
  }

  if (requiresBookCompletion && !isBookCompleted) {
    return {
      workflowState: 'in_progress',
      objectiveMet: false,
      requiresSubjectiveValidation,
      canComplete: false,
      missingReason: `Conclua "${book.title}" na Biblioteca antes de validar esta missão épica.`,
      progressLabel:
        book.format === 'audiobook'
          ? 'Audiolivro em andamento · aguarda conclusão'
          : `${book.currentPage}/${book.totalPages} págs. · aguarda conclusão`,
      progressPercent: Math.min(95, pagePct),
    };
  }

  if (objectiveRule === 'reach_half_or_50_pages') {
    const hasCompletedSessionOnBook = missionHistory.some(
      (m) =>
        m.bookId === book.id &&
        m.status === 'completed' &&
        !m.isDemoMode &&
        !m.endedEarlyWithoutReward
    );
    if (book.format === 'audiobook') {
      const met = isBookCompleted || book.currentPage >= 50 || hasCompletedSessionOnBook;
      if (!met) {
        return {
          workflowState: 'in_progress',
          objectiveMet: false,
          requiresSubjectiveValidation,
          canComplete: false,
          missingReason: `Conclua ao menos uma sessão neste audiolivro ou avance para 50% antes de validar.`,
          progressLabel: 'Audiolivro · aguarda sessão ou 50%',
          progressPercent: 20,
        };
      }
      return {
        workflowState: 'eligible',
        objectiveMet: true,
        requiresSubjectiveValidation,
        canComplete: true,
        progressLabel: 'Critério cumprido! Pronto para validar',
        progressPercent: 100,
      };
    }

    const halfPage = Math.ceil(book.totalPages / 2);
    const delta = Math.max(0, book.currentPage - baseline);
    const met = isBookCompleted || book.currentPage >= halfPage || delta >= 50;
    const targetPct = Math.max(
      Math.min(100, Math.round((book.currentPage / Math.max(1, halfPage)) * 100)),
      Math.min(100, Math.round((delta / 50) * 100))
    );
    if (!met) {
      return {
        workflowState: 'in_progress',
        objectiveMet: false,
        requiresSubjectiveValidation,
        canComplete: false,
        missingReason: `Avance +50 páginas após vincular (${delta}/50) ou alcance 50% de "${book.title}" (${book.currentPage}/${halfPage} págs.).`,
        progressLabel: `${book.currentPage}/${book.totalPages} págs. (+${delta}/50 ou 50%)`,
        progressPercent: Math.min(95, targetPct),
      };
    }
    return {
      workflowState: 'eligible',
      objectiveMet: true,
      requiresSubjectiveValidation,
      canComplete: true,
      progressLabel: `Critério objetivo cumprido (+${delta} págs. / ${pagePct}%)`,
      progressPercent: 100,
    };
  }

  if (objectiveRule === 'genre_novelty') {
    if (!book.genre.trim()) {
      return {
        workflowState: 'in_progress',
        objectiveMet: false,
        requiresSubjectiveValidation,
        canComplete: false,
        missingReason: 'Informe o gênero do livro na Biblioteca antes de validar.',
        progressLabel: 'Falta definir gênero na Biblioteca',
        progressPercent: 75,
      };
    }
    return {
      workflowState: 'eligible',
      objectiveMet: true,
      requiresSubjectiveValidation: true,
      canComplete: true,
      progressLabel: `Livro concluído (${book.genre}) · pronto para confirmar`,
      progressPercent: 100,
    };
  }

  if (objectiveRule === 'book_completed') {
    return {
      workflowState: 'eligible',
      objectiveMet: true,
      requiresSubjectiveValidation,
      canComplete: true,
      progressLabel: 'Livro concluído · pronto para validar',
      progressPercent: 100,
    };
  }

  // Modo B subjective challenges without full completion requirement:
  // require real reading progress after linking (pages advanced, completed session, or completed book)
  const hasRealSessionOnBook = missionHistory.some(
    (m) =>
      m.bookId === book.id &&
      m.status === 'completed' &&
      !m.isDemoMode &&
      !m.endedEarlyWithoutReward
  );
  const hasProgressed =
    isBookCompleted ||
    (book.format === 'audiobook'
      ? book.currentPage > baseline || hasRealSessionOnBook
      : book.currentPage > baseline);

  if (!hasProgressed) {
    return {
      workflowState: 'in_progress',
      objectiveMet: false,
      requiresSubjectiveValidation: true,
      canComplete: false,
      missingReason: `Leia e registre algum avanço em "${book.title}" (páginas ou sessão concluída) antes de validar esta missão épica.`,
      progressLabel: 'Em andamento · registre progresso na leitura',
      progressPercent: Math.max(10, Math.min(60, pagePct)),
    };
  }

  return {
    workflowState: 'eligible',
    objectiveMet: true,
    requiresSubjectiveValidation: true,
    canComplete: true,
    progressLabel: 'Progresso registrado · confirme e justifique para concluir',
    progressPercent: 100,
  };
}

export function syncEpicWorkflowStates(state: GameSaveData): GameSaveData {
  let changed = false;
  const nextEpics = state.epicMissions.map((epic) => {
    if (epic.status !== 'active') return epic;
    const evalRes = evaluateEpicEligibility(
      epic,
      state.books,
      state.missionHistory
    );
    if (epic.workflowState !== evalRes.workflowState) {
      changed = true;
      return {
        ...epic,
        workflowState: evalRes.workflowState,
      };
    }
    return epic;
  });

  if (!changed) return state;
  return {
    ...state,
    epicMissions: nextEpics,
  };
}

export function drawEpicMission(
  state: GameSaveData,
  mode: EpicMode,
  bookId?: string,
  forcedTemplateKey?: string
): { nextState: GameSaveData; epic: EpicMission | null; error?: string } {
  if (isReadingModeLocked(state)) {
    return {
      nextState: state,
      epic: null,
      error: 'Modo Leitura ativo — pause a sessão para sortear missões épicas.',
    };
  }

  let linkedBook: Book | undefined;
  if (mode === 'current_book') {
    if (!bookId) {
      return {
        nextState: state,
        epic: null,
        error:
          'Selecione um livro em andamento para sortear uma missão compatível.',
      };
    }
    linkedBook = state.books.find((b) => b.id === bookId);
    if (!linkedBook) {
      return { nextState: state, epic: null, error: 'Livro não encontrado.' };
    }
    if (linkedBook.status === 'completed' || linkedBook.completionRewardClaimed) {
      return {
        nextState: state,
        epic: null,
        error: 'Escolha um livro em andamento ou ainda não concluído.',
      };
    }
    if (linkedBook.epicRewardClaimed) {
      return {
        nextState: state,
        epic: null,
        error: 'Este livro já recebeu a recompensa máxima de 1 missão épica.',
      };
    }
    const alreadyActiveForBook = state.epicMissions.find(
      (e) => e.bookId === bookId && e.status === 'active'
    );
    if (alreadyActiveForBook) {
      return {
        nextState: state,
        epic: alreadyActiveForBook,
        error: 'Este livro já possui uma missão épica ativa.',
      };
    }
  }

  const pool = EPIC_MISSION_TEMPLATES.filter((t) => t.mode === mode);
  const existingTitles = new Set(
    state.epicMissions.filter((e) => e.status === 'active').map((e) => e.title)
  );
  const available = pool.filter((t) => !existingTitles.has(t.title));
  const choicePool = available.length > 0 ? available : pool;
  const forcedTemplate = forcedTemplateKey
    ? EPIC_MISSION_TEMPLATES.find((t) => t.templateKey === forcedTemplateKey)
    : undefined;
  const template =
    forcedTemplate ?? choicePool[Math.floor(Math.random() * choicePool.length)];
  const now = new Date().toISOString();

  const epic: EpicMission = {
    id: generateId('epic'),
    mode,
    templateKey: template.templateKey,
    title: template.title,
    description: template.description,
    challengeRule: template.challengeRule,
    validationType: template.validationType,
    requiresBookCompletion: template.requiresBookCompletion,
    objectiveRule: template.objectiveRule,
    justificationPrompt: template.justificationPrompt,
    baselineBookPage:
      mode === 'current_book' && linkedBook
        ? linkedBook.format === 'audiobook'
          ? 0
          : linkedBook.currentPage
        : undefined,
    bookId: mode === 'current_book' ? bookId : undefined,
    status: 'active',
    workflowState: 'offered',
    rewardSteps: GAME_CONFIG.bookRewards.epicBonusSteps,
    createdAt: now,
    offeredAt: now,
  };

  const nextBooks =
    mode === 'current_book' && bookId
      ? state.books.map((b) =>
          b.id === bookId ? { ...b, epicMissionId: epic.id } : b
        )
      : state.books;

  return {
    epic,
    nextState: {
      ...state,
      books: nextBooks,
      epicMissions: [epic, ...state.epicMissions],
      adventureLog: appendLog(state.adventureLog, {
        kind: 'epic',
        title: `Carta Épica oferecida: ${epic.title}`,
        details:
          mode === 'next_book'
            ? 'Modo A · Aguardando aceite e vínculo de livro.'
            : 'Modo B · Aguardando aceite para iniciar no livro atual.',
        stepsDelta: 0,
      }),
    },
  };
}

export function acceptEpicMission(
  state: GameSaveData,
  epicId: string
): { nextState: GameSaveData; error?: string } {
  if (isReadingModeLocked(state)) {
    return {
      nextState: state,
      error: 'Modo Leitura ativo — pause a sessão para aceitar missões épicas.',
    };
  }
  const epic = state.epicMissions.find((e) => e.id === epicId);
  if (!epic || epic.status !== 'active') {
    return { nextState: state, error: 'Carta épica inválida ou encerrada.' };
  }
  if (epic.workflowState && epic.workflowState !== 'offered') {
    return { nextState: state };
  }

  const now = new Date().toISOString();
  const linkedBook = epic.bookId
    ? state.books.find((b) => b.id === epic.bookId)
    : undefined;
  const baselineBookPage = linkedBook
    ? linkedBook.format === 'audiobook'
      ? 0
      : linkedBook.currentPage
    : epic.baselineBookPage;

  const updatedState: GameSaveData = {
    ...state,
    epicMissions: state.epicMissions.map((em) =>
      em.id === epicId
        ? {
            ...em,
            acceptedAt: now,
            linkedAt: em.bookId ? em.linkedAt || now : undefined,
            baselineBookPage,
            workflowState: em.bookId ? ('in_progress' as const) : ('accepted' as const),
          }
        : em
    ),
    adventureLog: appendLog(state.adventureLog, {
      kind: 'epic',
      title: `Carta Épica aceita: ${epic.title}`,
      details: linkedBook
        ? `Desafio iniciado em "${linkedBook.title}".`
        : 'Aceita! Agora vincule um livro da Biblioteca para iniciar.',
      stepsDelta: 0,
    }),
  };

  return { nextState: syncEpicWorkflowStates(updatedState) };
}

export function linkBookToEpicMission(
  state: GameSaveData,
  epicId: string,
  bookId: string
): { nextState: GameSaveData; error?: string } {
  if (isReadingModeLocked(state)) {
    return {
      nextState: state,
      error: 'Modo Leitura ativo — pause a sessão para vincular livros.',
    };
  }
  const epic = state.epicMissions.find((e) => e.id === epicId);
  if (!epic || epic.status !== 'active') {
    return { nextState: state, error: 'Carta épica inválida ou encerrada.' };
  }
  const book = state.books.find((b) => b.id === bookId);
  if (!book) return { nextState: state, error: 'Livro não encontrado.' };
  if (book.epicRewardClaimed) {
    return {
      nextState: state,
      error: 'Este livro já recebeu sua recompensa épica única.',
    };
  }
  if (book.status === 'completed' || book.completionRewardClaimed) {
    return {
      nextState: state,
      error: 'Não é possível vincular uma nova carta épica a um livro já concluído.',
    };
  }
  const conflict = state.epicMissions.find(
    (e) => e.id !== epicId && e.status === 'active' && e.bookId === bookId
  );
  if (conflict) {
    return {
      nextState: state,
      error: `Este livro já está vinculado à carta ativa "${conflict.title}".`,
    };
  }

  const now = new Date().toISOString();
  const prevBookId = epic.bookId;
  const baseline = book.format === 'audiobook' ? 0 : book.currentPage;

  const updatedState: GameSaveData = {
    ...state,
    epicMissions: state.epicMissions.map((em) =>
      em.id === epicId
        ? {
            ...em,
            bookId,
            acceptedAt: em.acceptedAt || now,
            linkedAt: now,
            baselineBookPage: baseline,
            workflowState: 'in_progress' as const,
          }
        : em
    ),
    books: state.books.map((b) => {
      if (b.id === bookId) return { ...b, epicMissionId: epicId };
      if (prevBookId && b.id === prevBookId && b.epicMissionId === epicId) {
        return { ...b, epicMissionId: undefined };
      }
      return b;
    }),
    adventureLog: appendLog(state.adventureLog, {
      kind: 'epic',
      title: `Livro vinculado à Épica: ${epic.title}`,
      details: `Obra selecionada: "${book.title}".`,
      stepsDelta: 0,
    }),
  };

  return {
    nextState: syncEpicWorkflowStates(updatedState),
  };
}

export function completeEpicMission(
  state: GameSaveData,
  epicId: string,
  overrideBookId?: string,
  validation?: EpicValidationInput
): { nextState: GameSaveData; error?: string } {
  if (isReadingModeLocked(state)) {
    return {
      nextState: state,
      error: 'Modo Leitura ativo — pause a sessão para validar missões épicas.',
    };
  }
  const epic = state.epicMissions.find((e) => e.id === epicId);
  if (!epic || epic.status !== 'active') {
    return { nextState: state, error: 'Missão épica já concluída ou inválida.' };
  }

  if (epic.workflowState === 'offered') {
    return {
      nextState: state,
      error: 'Aceite a carta épica antes de iniciar e concluir o desafio.',
    };
  }

  const targetBookId = overrideBookId ?? epic.bookId;
  if (!targetBookId) {
    return {
      nextState: state,
      error:
        'Vincule um livro a esta missão épica antes de reivindicar a recompensa.',
    };
  }

  const book = state.books.find((b) => b.id === targetBookId);
  if (!book) {
    return { nextState: state, error: 'Livro vinculado não encontrado.' };
  }
  if (book.epicRewardClaimed) {
    return {
      nextState: state,
      error: 'Cada livro pode receber no máximo 1 recompensa de missão épica.',
    };
  }

  const evalRes = evaluateEpicEligibility(
    { ...epic, bookId: targetBookId },
    state.books,
    state.missionHistory
  );

  if (!evalRes.objectiveMet) {
    return {
      nextState: state,
      error:
        evalRes.missingReason ||
        'Os critérios mínimos desta missão épica ainda não foram cumpridos.',
    };
  }

  if (evalRes.requiresSubjectiveValidation) {
    const trimmedNote = (validation?.justification ?? '').trim();
    if (!validation?.confirmed || trimmedNote.length < 8) {
      return {
        nextState: state,
        error:
          'Confirme o cumprimento do critério e preencha uma breve justificativa (mínimo 8 caracteres).',
      };
    }
  }

  // Per-book unique operation ID prevents duplicate epic reward for the same book even across different cards
  const opId = `complete_epic:book:${book.id}`;
  if (
    state.processedOperationIds.includes(opId) ||
    state.rewardLedger.some((r) => r.operationId === opId)
  ) {
    return {
      nextState: state,
      error: 'Este livro já teve sua recompensa épica registrada.',
    };
  }

  const now = new Date().toISOString();
  const steps = GAME_CONFIG.bookRewards.epicBonusSteps;
  const trimmedNote = validation?.justification?.trim();

  const nextEpics = state.epicMissions.map((e) =>
    e.id === epicId
      ? {
          ...e,
          status: 'completed' as const,
          workflowState: 'completed' as const,
          bookId: book.id,
          validationConfirmed: true,
          validationNote: trimmedNote || e.validationNote,
          completedAt: now,
        }
      : e
  );

  const nextBooks = state.books.map((b) =>
    b.id === book.id
      ? { ...b, epicMissionId: epic.id, epicRewardClaimed: true }
      : b
  );

  const preRewardState: GameSaveData = {
    ...state,
    epicMissions: nextEpics,
    books: nextBooks,
  };

  return {
    nextState: grantBoardReward(preRewardState, {
      operationId: opId,
      source: 'epic',
      sourceId: epic.id,
      title: `Missão Épica concluída: ${epic.title}`,
      steps,
    }).nextState,
  };
}

export function discardEpicMission(
  state: GameSaveData,
  epicId: string
): GameSaveData {
  if (isReadingModeLocked(state)) return state;
  const epic = state.epicMissions.find((e) => e.id === epicId);
  if (!epic || epic.status !== 'active') return state;

  return {
    ...state,
    epicMissions: state.epicMissions.map((e) =>
      e.id === epicId && e.status === 'active'
        ? { ...e, status: 'discarded', workflowState: 'cancelled' as const }
        : e
    ),
    books: state.books.map((b) =>
      b.epicMissionId === epicId && !b.epicRewardClaimed
        ? { ...b, epicMissionId: undefined }
        : b
    ),
  };
}

const BINGO_LINES: { id: string; indices: number[] }[] = [
  { id: 'row_0', indices: [0, 1, 2, 3] },
  { id: 'row_1', indices: [4, 5, 6, 7] },
  { id: 'row_2', indices: [8, 9, 10, 11] },
  { id: 'row_3', indices: [12, 13, 14, 15] },
  { id: 'col_0', indices: [0, 4, 8, 12] },
  { id: 'col_1', indices: [1, 5, 9, 13] },
  { id: 'col_2', indices: [2, 6, 10, 14] },
  { id: 'col_3', indices: [3, 7, 11, 15] },
  { id: 'diag_main', indices: [0, 5, 10, 15] },
  { id: 'diag_anti', indices: [3, 6, 9, 12] },
];

export function markBingoCell(
  state: GameSaveData,
  cellId: string,
  bookId?: string
): {
  nextState: GameSaveData;
  stepsEarned: number;
  newLinesCount: number;
  completedFullCard: boolean;
} {
  if (isReadingModeLocked(state)) {
    return {
      nextState: state,
      stepsEarned: 0,
      newLinesCount: 0,
      completedFullCard: false,
    };
  }
  const cell = state.bingo.cells.find((c) => c.id === cellId);
  if (!cell || cell.marked || cell.rewardClaimed) {
    return {
      nextState: state,
      stepsEarned: 0,
      newLinesCount: 0,
      completedFullCard: false,
    };
  }

  // Guard: all Bingo challenges require automatic verified eligibility before stamping
  if (!cell.eligible) {
    return {
      nextState: state,
      stepsEarned: 0,
      newLinesCount: 0,
      completedFullCard: false,
    };
  }

  const cellOpId = `bingo_cell:${state.bingo.id}:${cellId}`;
  if (state.processedOperationIds.includes(cellOpId)) {
    return {
      nextState: state,
      stepsEarned: 0,
      newLinesCount: 0,
      completedFullCard: false,
    };
  }

  const now = new Date().toISOString();
  const nextCells = state.bingo.cells.map((c) =>
    c.id === cellId
      ? {
          ...c,
          marked: true,
          eligible: false,
          markedAt: now,
          bookId: bookId ?? c.bookId,
          rewardClaimed: true,
        }
      : c
  );
  const nextUsedKeys =
    cell.eligibleEventKey &&
    !state.usedBingoEventKeys.includes(cell.eligibleEventKey)
      ? [...state.usedBingoEventKeys, cell.eligibleEventKey]
      : state.usedBingoEventKeys;

  const newlyCompletedLines: string[] = [];
  for (const line of BINGO_LINES) {
    if (state.bingo.completedLineIds.includes(line.id)) continue;
    const allMarked = line.indices.every((idx) => nextCells[idx]?.marked);
    if (allMarked) {
      newlyCompletedLines.push(line.id);
    }
  }

  const all16Marked = nextCells.every((c) => c.marked);
  const completedFullCard = all16Marked && !state.bingo.fullCardRewardClaimed;

  let workingState: GameSaveData = {
    ...state,
    usedBingoEventKeys: nextUsedKeys,
    bingo: {
      ...state.bingo,
      cells: nextCells,
      completedLineIds: [
        ...state.bingo.completedLineIds,
        ...newlyCompletedLines,
      ],
      fullCardRewardClaimed:
        state.bingo.fullCardRewardClaimed || completedFullCard,
    },
  };

  let totalStepsEarned = 0;

  // 1. Cell reward
  const cellRes = grantBoardReward(workingState, {
    operationId: cellOpId,
    source: 'bingo_cell',
    sourceId: cellId,
    title: `Bingo casa marcada: ${cell.prompt}`,
    steps: GAME_CONFIG.bingoRewards.cellSteps,
  });
  workingState = cellRes.nextState;
  totalStepsEarned += cellRes.stepsAwarded;

  // 2. Each newly completed line
  for (const lineId of newlyCompletedLines) {
    const lineOpId = `bingo_line:${state.bingo.id}:${lineId}`;
    const lineRes = grantBoardReward(workingState, {
      operationId: lineOpId,
      source: 'bingo_line',
      sourceId: lineId,
      title: `Bingo linha completa (${lineId})`,
      steps: GAME_CONFIG.bingoRewards.lineSteps,
    });
    workingState = lineRes.nextState;
    totalStepsEarned += lineRes.stepsAwarded;
  }

  // 3. Full 4x4 card completion
  if (completedFullCard) {
    const fullOpId = `bingo_full:${state.bingo.id}`;
    const fullRes = grantBoardReward(workingState, {
      operationId: fullOpId,
      source: 'bingo_full',
      sourceId: state.bingo.id,
      title: `Bingo cartela #${state.bingo.roundNumber} completa!`,
      steps: GAME_CONFIG.bingoRewards.fullCardSteps,
    });
    workingState = fullRes.nextState;
    totalStepsEarned += fullRes.stepsAwarded;
  }

  // Record permanent Bingo stamp on the journey (linked to Challenge Tile if discovered on one, else current tile)
  const linkedDiscovery = (workingState.challengeTileDiscoveries || []).find(
    (d) => d.bingoBoardId === state.bingo.id && d.bingoCellId === cellId
  );
  const stampTileIndex =
    linkedDiscovery?.tileIndex ?? workingState.board.currentTile;
  const stampLapNumber =
    linkedDiscovery?.lapNumber ?? workingState.board.lapsCompleted + 1;
  const stampAchId = `ach:bingo_stamp:${state.bingo.id}:${cellId}`;
  const linkedBook = (bookId ?? cell.bookId)
    ? workingState.books.find((b) => b.id === (bookId ?? cell.bookId))
    : undefined;

  const updatedDiscoveries = (workingState.challengeTileDiscoveries || []).map(
    (d) =>
      d.bingoBoardId === state.bingo.id && d.bingoCellId === cellId
        ? { ...d, status: 'stamped' as const }
        : d
  );

  const updatedAchievements = upsertJourneyAchievement(
    workingState.journeyAchievements || [],
    {
      id: stampAchId,
      playerId: workingState.profile.id,
      kind: 'bingo_stamp',
      sourceId: cellId,
      title: cell.prompt,
      description:
        cell.eligibleReason ||
        `Carimbado na cartela de Bingo #${state.bingo.roundNumber}.`,
      tileIndex: stampTileIndex,
      lapNumber: stampLapNumber,
      unlockedAt: now,
      routeVersion: BOARD_ROUTE_VERSION_EXPEDITION,
      bingoBoardId: state.bingo.id,
      bingoRoundNumber: state.bingo.roundNumber,
      bookId: linkedBook?.id,
      bookTitle: linkedBook?.title,
      stepsAwarded: totalStepsEarned,
      conditionLabel: getBingoCategoryConditionLabel(cell.category),
      visualVariant: cell.category || 'manual',
    }
  );

  // Annotate the existing Bingo reward Chronicle entry with achievement link without reordering adventureLog[0]
  const expectedLogTitle = `Bingo casa marcada: ${cell.prompt}`;
  const hasExistingCellLog = workingState.adventureLog.some(
    (entry) => entry.title === expectedLogTitle && !entry.achievementId
  );
  let updatedLog = hasExistingCellLog
    ? workingState.adventureLog.map((entry) =>
        entry.title === expectedLogTitle && !entry.achievementId
          ? {
              ...entry,
              tileIndex: stampTileIndex,
              lapNumber: stampLapNumber,
              achievementId: stampAchId,
            }
          : entry
      )
    : appendLog(workingState.adventureLog, {
        kind: 'bingo',
        title: expectedLogTitle,
        details: `Casa carimbada na cartela #${state.bingo.roundNumber}.`,
        stepsDelta: 0,
        tileIndex: stampTileIndex,
        lapNumber: stampLapNumber,
        achievementId: stampAchId,
      });

  if (GAME_CONFIG.bingoRewards.lineSteps === 0 && newlyCompletedLines.length > 0) {
    updatedLog = appendLog(updatedLog, {
      kind: 'bingo',
      title:
        newlyCompletedLines.length === 1
          ? `Linha fechada no Bingo #${state.bingo.roundNumber}`
          : `${newlyCompletedLines.length} linhas fechadas no Bingo #${state.bingo.roundNumber}`,
      details: 'Recompensa creditada em moedas no cofre do leitor.',
      stepsDelta: 0,
      tileIndex: stampTileIndex,
      lapNumber: stampLapNumber,
    });
  }

  if (GAME_CONFIG.bingoRewards.fullCardSteps === 0 && completedFullCard) {
    updatedLog = appendLog(updatedLog, {
      kind: 'bingo',
      title: `Bingo cartela #${state.bingo.roundNumber} completa!`,
      details: 'Recompensa de cartela cheia creditada em moedas no cofre do leitor.',
      stepsDelta: 0,
      tileIndex: stampTileIndex,
      lapNumber: stampLapNumber,
    });
  }

  const nextPendingOffer =
    workingState.pendingChallengeOffer?.bingoCellId === cellId &&
    workingState.pendingChallengeOffer?.bingoBoardId === state.bingo.id
      ? null
      : workingState.pendingChallengeOffer;

  workingState = evaluateTrophies({
    ...workingState,
    journeyAchievements: updatedAchievements,
    challengeTileDiscoveries: updatedDiscoveries,
    pendingChallengeOffer: nextPendingOffer,
    adventureLog: updatedLog,
  });

  return {
    nextState: workingState,
    stepsEarned: totalStepsEarned,
    newLinesCount: newlyCompletedLines.length,
    completedFullCard,
  };
}

export function startNewBingoRound(state: GameSaveData): {
  nextState: GameSaveData;
  error?: string;
} {
  if (isReadingModeLocked(state)) {
    return {
      nextState: state,
      error: 'Modo Leitura ativo — pause a sessão para sortear nova cartela.',
    };
  }
  const markedCount = state.bingo.cells.filter((c) => c.marked).length;
  // Prevent infinite reset farming: only allow new round when card is complete OR zero cells were marked yet
  if (!state.bingo.fullCardRewardClaimed && markedCount > 0) {
    return {
      nextState: state,
      error:
        'Conclua as 16 casas da cartela atual antes de sortear uma nova rodada de Bingo.',
    };
  }

  return {
    nextState: {
      ...state,
      bingo: createBingoBoard(state.bingo.roundNumber + 1),
      pendingChallengeOffer: null,
      adventureLog: appendLog(state.adventureLog, {
        kind: 'bingo',
        title: `Nova cartela de Bingo #${state.bingo.roundNumber + 1}`,
        details: 'Uma nova cartela 4×4 foi sorteada para continuar a aventura.',
        stepsDelta: 0,
      }),
    },
  };
}

export function addStandaloneReward(
  state: GameSaveData,
  title: string
): GameSaveData {
  if (isReadingModeLocked(state)) return state;
  const trimmed = title.trim();
  if (!trimmed) return state;
  const reward: PersonalRewardRecord = {
    id: generateId('rew'),
    title: trimmed,
    unlocked: true,
    claimed: false,
    unlockedAt: new Date().toISOString(),
    isPrivate: true,
  };
  return {
    ...state,
    personalRewards: [reward, ...state.personalRewards],
  };
}

export function toggleClaimPersonalReward(
  state: GameSaveData,
  rewardId: string
): GameSaveData {
  if (isReadingModeLocked(state)) return state;
  const now = new Date().toISOString();
  return {
    ...state,
    personalRewards: state.personalRewards.map((r) => {
      if (r.id !== rewardId || !r.unlocked) return r;
      return {
        ...r,
        claimed: !r.claimed,
        claimedAt: !r.claimed ? now : undefined,
      };
    }),
  };
}

export function updatePlayerProfile(
  state: GameSaveData,
  patch: Partial<
    Pick<
      GameSaveData['profile'],
      | 'name'
      | 'readerTitle'
      | 'pawnId'
      | 'soundEnabled'
      | 'demoSpeedTimer'
      | 'dailyQuickMissionLimit'
    >
  >
): GameSaveData {
  if (isReadingModeLocked(state)) {
    // Allow only non-gameplay audio accessibility preference during Reading Mode
    if (patch.soundEnabled === undefined) return state;
    return {
      ...state,
      profile: {
        ...state.profile,
        soundEnabled: patch.soundEnabled,
        updatedAt: new Date().toISOString(),
      },
    };
  }

  const limit =
    patch.dailyQuickMissionLimit !== undefined
      ? Math.min(
          GAME_CONFIG.maxDailyQuickMissionLimit,
          Math.max(
            GAME_CONFIG.minDailyQuickMissionLimit,
            Math.round(patch.dailyQuickMissionLimit)
          )
        )
      : state.profile.dailyQuickMissionLimit;

  // Do not allow flipping demoSpeedTimer while an active mission exists
  const nextDemoSpeed =
    patch.demoSpeedTimer !== undefined && !state.activeMission
      ? patch.demoSpeedTimer
      : state.profile.demoSpeedTimer;

  const prevUpdatedMs = Date.parse(state.profile.updatedAt || '');
  const nowMs = Date.now();
  const nextUpdatedAt = new Date(
    Number.isFinite(prevUpdatedMs) && prevUpdatedMs >= nowMs
      ? prevUpdatedMs + 1
      : nowMs
  ).toISOString();

  return {
    ...state,
    profile: {
      ...state.profile,
      ...patch,
      demoSpeedTimer: nextDemoSpeed,
      dailyQuickMissionLimit: limit,
      updatedAt: nextUpdatedAt,
    },
  };
}

export function hasMeaningfulLocalProgress(save: GameSaveData): boolean {
  if (!save) return false;
  return Boolean(
    save.onboarded ||
      save.board.totalSteps > 0 ||
      save.books.length > 0 ||
      save.missionHistory.length > 0 ||
      save.activeMission !== null ||
      save.epicMissions.length > 0 ||
      save.unlockedTrophies.length > 0 ||
      save.personalRewards.length > 0 ||
      save.processedOperationIds.length > 0 ||
      save.bingo.cells.some((c) => c.marked || c.eligible)
  );
}

export function hasUnmergedBookEdits(cloudBook: Book, localBook: Book): boolean {
  if (
    (localBook.maxPageReached ?? localBook.currentPage) >
    (cloudBook.maxPageReached ?? cloudBook.currentPage)
  ) {
    return true;
  }
  if (
    (localBook.status === 'completed' && cloudBook.status !== 'completed') ||
    (localBook.completionRewardClaimed && !cloudBook.completionRewardClaimed) ||
    (localBook.epicRewardClaimed && !cloudBook.epicRewardClaimed)
  ) {
    return true;
  }

  const cloudUpdatedAt =
    cloudBook.updatedAt ||
    cloudBook.completedAt ||
    cloudBook.startedAt ||
    cloudBook.createdAt ||
    '';
  const localUpdatedAt =
    localBook.updatedAt ||
    localBook.completedAt ||
    localBook.startedAt ||
    localBook.createdAt ||
    '';
  if (!(localUpdatedAt > cloudUpdatedAt)) {
    return false;
  }

  return (
    localBook.title !== cloudBook.title ||
    localBook.author !== cloudBook.author ||
    localBook.genre !== cloudBook.genre ||
    localBook.totalPages !== cloudBook.totalPages ||
    localBook.currentPage !== cloudBook.currentPage ||
    localBook.personalReward !== cloudBook.personalReward ||
    (localBook.format ?? 'book') !== (cloudBook.format ?? 'book') ||
    localBook.status !== cloudBook.status ||
    (localBook.coverUrl ?? null) !== (cloudBook.coverUrl ?? null) ||
    (localBook.rating ?? null) !== (cloudBook.rating ?? null)
  );
}

export function hasUnmergedLocalProgress(
  cloudSave: GameSaveData,
  localSave: GameSaveData
): boolean {
  if (!hasMeaningfulLocalProgress(localSave)) return false;
  if (!hasMeaningfulLocalProgress(cloudSave)) return true;

  const cloudOpSet = new Set(cloudSave.processedOperationIds);
  if (localSave.processedOperationIds.some((id) => !cloudOpSet.has(id))) {
    return true;
  }

  const cloudBookMap = new Map(cloudSave.books.map((b) => [b.id, b]));
  for (const lb of localSave.books) {
    const cb = cloudBookMap.get(lb.id);
    if (!cb) return true;
    if (hasUnmergedBookEdits(cb, lb)) {
      return true;
    }
  }

  const cloudMissionIds = new Set(cloudSave.missionHistory.map((m) => m.id));
  if (localSave.missionHistory.some((m) => !cloudMissionIds.has(m.id))) {
    return true;
  }

  const cloudEpicIds = new Set(cloudSave.epicMissions.map((e) => e.id));
  if (localSave.epicMissions.some((e) => !cloudEpicIds.has(e.id))) {
    return true;
  }

  if (localSave.activeMission && !cloudSave.activeMission) {
    return true;
  }

  if (localSave.board.totalSteps > cloudSave.board.totalSteps) {
    return true;
  }

  const localProfUpdated = localSave.profile.updatedAt || '';
  const cloudProfUpdated = cloudSave.profile.updatedAt || '';
  if (
    localProfUpdated > cloudProfUpdated &&
    (localSave.profile.name !== cloudSave.profile.name ||
      localSave.profile.readerTitle !== cloudSave.profile.readerTitle ||
      localSave.profile.pawnId !== cloudSave.profile.pawnId ||
      localSave.profile.dailyQuickMissionLimit !==
        cloudSave.profile.dailyQuickMissionLimit ||
      localSave.profile.soundEnabled !== cloudSave.profile.soundEnabled)
  ) {
    return true;
  }

  return false;
}

export function mergeLocalAndCloudSaves(
  cloudSaveRaw: GameSaveData,
  localSaveRaw: GameSaveData,
  targetUid: string
): GameSaveData {
  const cloud = migrateSaveData(cloudSaveRaw, targetUid);
  const local = migrateSaveData(localSaveRaw, targetUid);

  const cloudHasProgress = hasMeaningfulLocalProgress(cloud);
  const localHasProgress = hasMeaningfulLocalProgress(local);

  if (!localHasProgress) {
    return migrateSaveData(
      {
        ...cloud,
        profile: {
          ...cloud.profile,
          id: targetUid,
          updatedAt: new Date().toISOString(),
        },
      },
      targetUid
    );
  }

  if (!cloudHasProgress) {
    return migrateSaveData(
      {
        ...local,
        profile: {
          ...local.profile,
          id: targetUid,
          name:
            local.profile.name.trim() ||
            cloud.profile.name.trim() ||
            'Leitor Aventureiro',
          readerTitle:
            local.profile.readerTitle.trim() ||
            cloud.profile.readerTitle.trim() ||
            'Viajante de Histórias',
          updatedAt: new Date().toISOString(),
        },
      },
      targetUid
    );
  }

  const nowIso = new Date().toISOString();

  // 1. Merge Books idempotently by id (preserving editable metadata, covers, and ratings via updatedAt)
  const bookMap = new Map<string, Book>();
  for (const b of cloud.books) {
    bookMap.set(b.id, b);
  }
  for (const lb of local.books) {
    const existing = bookMap.get(lb.id);
    if (!existing) {
      bookMap.set(lb.id, lb);
    } else {
      const existingUpdatedAt =
        existing.updatedAt || existing.completedAt || existing.startedAt || existing.createdAt || '';
      const localUpdatedAt =
        lb.updatedAt || lb.completedAt || lb.startedAt || lb.createdAt || '';
      const localIsNewer = localUpdatedAt > existingUpdatedAt;
      const newerBook = localIsNewer ? lb : existing;
      const olderBook = localIsNewer ? existing : lb;

      const completed =
        existing.status === 'completed' ||
        lb.status === 'completed' ||
        existing.completionRewardClaimed ||
        lb.completionRewardClaimed;
      const totalPages = localIsNewer
        ? lb.totalPages
        : Math.max(existing.totalPages, lb.totalPages);
      const maxPage = Math.max(
        existing.maxPageReached ?? existing.currentPage,
        lb.maxPageReached ?? lb.currentPage
      );
      const currentPage = completed
        ? totalPages
        : Math.min(totalPages, Math.max(existing.currentPage, lb.currentPage));

      // Preserve coverUrl & rating safely even when merging against older clients lacking updatedAt
      const mergedCoverUrl =
        newerBook.coverUrl !== undefined && newerBook.coverUrl !== null
          ? newerBook.coverUrl
          : localIsNewer && lb.updatedAt && lb.coverUrl === null
          ? null
          : olderBook.coverUrl ?? null;
      const mergedRating =
        newerBook.rating !== undefined && newerBook.rating !== null
          ? newerBook.rating
          : localIsNewer && lb.updatedAt && lb.rating === null
          ? null
          : olderBook.rating ?? null;

      bookMap.set(lb.id, {
        ...existing,
        title: newerBook.title || existing.title,
        author: newerBook.author || existing.author,
        genre: newerBook.genre || existing.genre,
        personalReward: newerBook.personalReward ?? existing.personalReward,
        format: newerBook.format ?? existing.format ?? 'book',
        coverUrl: mergedCoverUrl,
        rating: mergedRating,
        sharedWithClub: Boolean(
          newerBook.sharedWithClub !== undefined
            ? newerBook.sharedWithClub
            : olderBook.sharedWithClub
        ),
        totalPages,
        currentPage,
        maxPageReached: Math.min(totalPages, Math.max(maxPage, currentPage)),
        status: completed ? 'completed' : newerBook.status,
        completionRewardClaimed:
          existing.completionRewardClaimed || lb.completionRewardClaimed,
        epicRewardClaimed: existing.epicRewardClaimed || lb.epicRewardClaimed,
        ...(existing.historicalArchive || lb.historicalArchive
          ? { historicalArchive: true }
          : {}),
        epicMissionId: existing.epicMissionId || lb.epicMissionId,
        startedAt: existing.startedAt || lb.startedAt,
        completedAt: existing.completedAt || lb.completedAt,
        updatedAt:
          localIsNewer
            ? localUpdatedAt || nowIso
            : existingUpdatedAt || nowIso,
      });
    }
  }
  const mergedBooks = Array.from(bookMap.values()).slice(0, 300);

  // 2. Merge Epic Missions by id
  const epicPriority = (em: EpicMission): number => {
    if (em.status === 'completed' || em.workflowState === 'completed') return 3;
    if (em.status === 'discarded' || em.workflowState === 'cancelled') return 2;
    if (em.workflowState === 'eligible') return 1.5;
    if (em.bookId) return 1.2;
    return 1;
  };
  const epicMap = new Map<string, EpicMission>();
  for (const em of [...cloud.epicMissions, ...local.epicMissions]) {
    const prev = epicMap.get(em.id);
    if (!prev || epicPriority(em) > epicPriority(prev)) {
      epicMap.set(em.id, em);
    }
  }
  const mergedEpics = Array.from(epicMap.values()).slice(0, 150);

  // 3. Merge Mission History by id (newest first)
  const historyMap = new Map<string, ActiveMission>();
  for (const m of [...cloud.missionHistory, ...local.missionHistory]) {
    if (!historyMap.has(m.id)) {
      historyMap.set(m.id, m);
    }
  }
  const mergedHistory = Array.from(historyMap.values())
    .sort((a, b) =>
      (b.completedAt || b.createdAt).localeCompare(a.completedAt || a.createdAt)
    )
    .slice(0, 60);

  // 4. Merge Personal Rewards by id
  const rewardMap = new Map<string, PersonalRewardRecord>();
  for (const pr of cloud.personalRewards) {
    rewardMap.set(pr.id, pr);
  }
  for (const lpr of local.personalRewards) {
    const prev = rewardMap.get(lpr.id);
    if (!prev) {
      rewardMap.set(lpr.id, lpr);
    } else {
      rewardMap.set(lpr.id, {
        ...prev,
        unlocked: prev.unlocked || lpr.unlocked,
        claimed: prev.claimed || lpr.claimed,
        unlockedAt: prev.unlockedAt || lpr.unlockedAt,
        claimedAt: prev.claimedAt || lpr.claimedAt,
      });
    }
  }
  const mergedPersonalRewards = Array.from(rewardMap.values()).slice(0, 300);

  // 5. Merge Trophies by trophyId
  const trophyMap = new Map<string, TrophyUnlock>();
  for (const t of [...cloud.unlockedTrophies, ...local.unlockedTrophies]) {
    const prev = trophyMap.get(t.trophyId);
    if (!prev || t.unlockedAt < prev.unlockedAt) {
      trophyMap.set(t.trophyId, t);
    }
  }
  const mergedTrophies = Array.from(trophyMap.values()).slice(0, 30);

  // 6. Merge Used Bingo Event Keys
  const mergedBingoKeys = Array.from(
    new Set([...cloud.usedBingoEventKeys, ...local.usedBingoEventKeys])
  ).slice(0, 500);

  // 7. Merge Bingo board state (if same card ID, synchronize cell states safely without reviving legacy manual cells)
  let mergedBingo: BingoBoard = migrateLegacyManualBingoCells(cloud.bingo);
  if (local.bingo.id === cloud.bingo.id) {
    const localCellById = new Map(local.bingo.cells.map((c) => [c.id, c]));
    mergedBingo = migrateLegacyManualBingoCells({
      ...cloud.bingo,
      cells: cloud.bingo.cells.map((cc) => {
        const lc = localCellById.get(cc.id);
        if (!lc) return cc;
        const marked = cc.marked || lc.marked;
        const rewardClaimed = cc.rewardClaimed || lc.rewardClaimed;
        // Prefer the marked side's prompt/metadata; otherwise prefer migrated automatic definition
        const baseCell =
          cc.marked && !lc.marked
            ? cc
            : lc.marked && !cc.marked
            ? lc
            : !cc.autoVerifiable && lc.autoVerifiable
            ? lc
            : cc;
        return {
          ...baseCell,
          marked,
          rewardClaimed,
          markedAt: cc.markedAt || lc.markedAt,
          eligible: marked ? false : cc.eligible || lc.eligible,
          eligibleAt: cc.eligibleAt || lc.eligibleAt,
          eligibleReason: cc.eligibleReason || lc.eligibleReason,
          eligibleEventKey: cc.eligibleEventKey || lc.eligibleEventKey,
          bookId: cc.bookId || lc.bookId,
        };
      }),
      completedLineIds: Array.from(
        new Set([...cloud.bingo.completedLineIds, ...local.bingo.completedLineIds])
      ).slice(0, 10),
      fullCardRewardClaimed:
        cloud.bingo.fullCardRewardClaimed || local.bingo.fullCardRewardClaimed,
    });
  }

  // 8. Merge Daily Progress safely
  const cloudDp = normalizeDailyProgress(cloud.dailyProgress);
  const localDp = normalizeDailyProgress(local.dailyProgress);
  const mergedDailyProgress: DailyProgress =
    cloudDp.dateKey === localDp.dateKey
      ? {
          dateKey: cloudDp.dateKey,
          rewardedQuickMissionsCount: Math.max(
            cloudDp.rewardedQuickMissionsCount,
            localDp.rewardedQuickMissionsCount
          ),
        }
      : cloudDp.dateKey > localDp.dateKey
      ? cloudDp
      : localDp;

  // 9. Merge Adventure Log without duplicate IDs
  const logMap = new Map<string, AdventureLogEntry>();
  for (const entry of [...cloud.adventureLog, ...local.adventureLog]) {
    if (entry?.id && !logMap.has(entry.id)) {
      logMap.set(entry.id, entry);
    }
  }
  const mergedLog = Array.from(logMap.values())
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 80);

  // 9b. Merge Journey Achievements & Challenge Tile Discoveries idempotently
  const achMap = new Map<string, JourneyAchievementRecord>();
  for (const a of [
    ...(cloud.journeyAchievements || []),
    ...(local.journeyAchievements || []),
  ]) {
    if (!a?.id) continue;
    const prev = achMap.get(a.id);
    if (!prev || (prev.tileIndex === null && a.tileIndex !== null)) {
      achMap.set(a.id, { ...a, playerId: targetUid });
    }
  }
  const mergedAchievements = Array.from(achMap.values())
    .sort((a, b) => b.unlockedAt.localeCompare(a.unlockedAt))
    .slice(0, 600);

  const discPriority: Record<ChallengeTileDiscovery['status'], number> = {
    stamped: 4,
    saved: 3,
    discovered: 2,
    ignored: 1,
  };
  const discMap = new Map<string, ChallengeTileDiscovery>();
  for (const d of [
    ...(cloud.challengeTileDiscoveries || []),
    ...(local.challengeTileDiscoveries || []),
  ]) {
    if (!d?.id) continue;
    const prev = discMap.get(d.id);
    if (!prev || discPriority[d.status] > discPriority[prev.status]) {
      discMap.set(d.id, { ...d, playerId: targetUid });
    }
  }
  const mergedDiscoveries = Array.from(discMap.values()).slice(0, 300);

  // Resolve activeMission safely across devices: never revive a session already completed/abandoned on either device
  const finishedMissionIds = new Set(mergedHistory.map((m) => m.id));
  const combinedProcessedOps = new Set([
    ...cloud.processedOperationIds,
    ...local.processedOperationIds,
  ]);
  const isMissionStillLive = (m: ActiveMission | null): m is ActiveMission =>
    Boolean(
      m &&
        m.status !== 'completed' &&
        m.status !== 'abandoned' &&
        !finishedMissionIds.has(m.id) &&
        !combinedProcessedOps.has(`complete_mission:${m.id}`)
    );

  const liveCloudMission = isMissionStillLive(cloud.activeMission)
    ? cloud.activeMission
    : null;
  const liveLocalMission = isMissionStillLive(local.activeMission)
    ? local.activeMission
    : null;

  let mergedActiveMission: ActiveMission | null = null;
  if (liveCloudMission && liveLocalMission) {
    if (liveCloudMission.id === liveLocalMission.id) {
      const cloudCheckpoint =
        liveCloudMission.sessionIntegrity?.lastCheckpointAtMs ??
        liveCloudMission.lastResumedAtMs ??
        0;
      const localCheckpoint =
        liveLocalMission.sessionIntegrity?.lastCheckpointAtMs ??
        liveLocalMission.lastResumedAtMs ??
        0;
      mergedActiveMission =
        localCheckpoint > cloudCheckpoint ||
        liveLocalMission.accumulatedElapsedMs >
          liveCloudMission.accumulatedElapsedMs
          ? liveLocalMission
          : liveCloudMission;
    } else {
      mergedActiveMission = liveCloudMission;
    }
  } else {
    mergedActiveMission = liveCloudMission ?? liveLocalMission;
  }

  // Preserve the most recent profile customizations (mascot pawnId, name, title, settings)
  // by comparing profile.updatedAt so a newer local mascot change is never clobbered by an older cloud snapshot.
  const localProfileUpdatedAt = local.profile.updatedAt || '';
  const cloudProfileUpdatedAt = cloud.profile.updatedAt || '';
  const localProfileUpdatedMs = Date.parse(localProfileUpdatedAt);
  const cloudProfileUpdatedMs = Date.parse(cloudProfileUpdatedAt);
  const localProfileIsNewer =
    Number.isFinite(localProfileUpdatedMs) && Number.isFinite(cloudProfileUpdatedMs)
      ? localProfileUpdatedMs > cloudProfileUpdatedMs
      : localProfileUpdatedAt > cloudProfileUpdatedAt;
  const preferredProfile = localProfileIsNewer ? local.profile : cloud.profile;
  const fallbackProfile = localProfileIsNewer ? cloud.profile : local.profile;

  let workingState: GameSaveData = {
    ...cloud,
    version: CURRENT_SAVE_VERSION,
    onboarded: cloud.onboarded || local.onboarded,
    profile: {
      ...preferredProfile,
      id: targetUid,
      name:
        preferredProfile.name.trim() ||
        fallbackProfile.name.trim() ||
        'Leitor Aventureiro',
      readerTitle:
        preferredProfile.readerTitle.trim() ||
        fallbackProfile.readerTitle.trim() ||
        'Viajante de Histórias',
      updatedAt: nowIso,
    },
    dailyProgress: mergedDailyProgress,
    activeMission: mergedActiveMission,
    missionHistory: mergedHistory,
    books: mergedBooks,
    epicMissions: mergedEpics,
    bingo: mergedBingo,
    usedBingoEventKeys: mergedBingoKeys,
    unlockedTrophies: mergedTrophies,
    personalRewards: mergedPersonalRewards,
    journeyAchievements: mergedAchievements,
    challengeTileDiscoveries: mergedDiscoveries,
    pendingChallengeOffer:
      cloud.pendingChallengeOffer ?? local.pendingChallengeOffer ?? null,
    adventureLog: mergedLog,
    processedOperationIds: [...cloud.processedOperationIds],
    rewardLedger: [...cloud.rewardLedger],
  };

  // 10. Replay ONLY unseen non-tile_event local rewards via grantBoardReward (never duplicate!)
  const unseenPrimaryLedger = local.rewardLedger
    .filter(
      (entry) =>
        entry.source !== 'tile_event' &&
        entry.stepsAwarded > 0 &&
        !workingState.processedOperationIds.includes(entry.operationId) &&
        !workingState.rewardLedger.some(
          (existing) => existing.operationId === entry.operationId
        )
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  for (const entry of unseenPrimaryLedger) {
    workingState = grantBoardReward(workingState, {
      operationId: entry.operationId,
      source: entry.source,
      sourceId: entry.sourceId,
      title: entry.title,
      steps: entry.stepsAwarded,
    }).nextState;
  }

  // Record any unseen zero-step processedOperationIds (e.g., post_mission_page or 0-step runs)
  const existingOpsSet = new Set(workingState.processedOperationIds);
  const extraZeroStepOps = local.processedOperationIds.filter(
    (opId) => !existingOpsSet.has(opId) && !opId.startsWith('tile_bonus:')
  );
  if (extraZeroStepOps.length > 0) {
    workingState = {
      ...workingState,
      processedOperationIds: [
        ...workingState.processedOperationIds,
        ...extraZeroStepOps,
      ].slice(-5000),
    };
  }

  return syncEpicWorkflowStates(evaluateTrophies(workingState));
}

