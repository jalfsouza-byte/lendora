export type PawnId = 'owl' | 'fox' | 'cat' | 'frog' | 'wolf' | 'turtle';

export type ScreenId =
  | 'board'
  | 'roulette'
  | 'timer'
  | 'library'
  | 'friends'
  | 'club'
  | 'shop'
  | 'challenges'
  | 'epics'
  | 'bingo'
  | 'trophies'
  | 'profile';

export type MissionCategory =
  | 'free_reading'
  | 'focus_challenge'
  | 'literary_exploration';

export type MissionMode = 'roulette' | 'free_reading';

export type MissionDuration = 10 | 25 | 40;

export type MissionStatus =
  | 'ready'
  | 'running'
  | 'paused'
  | 'completed'
  | 'abandoned';

export interface ReadingSessionSegment {
  startedAtMs: number;
  endedAtMs: number;
  durationMs: number;
}

export interface ReadingSessionIntegrity {
  startedAtMs: number;
  endedAtMs?: number;
  lastCheckpointAtMs: number;
  effectiveElapsedMs: number;
  pauseCount: number;
  segments: ReadingSessionSegment[];
  clientClockDriftSuspected: boolean;
  clockDriftEvents: number;
  validationSource: 'client_local' | 'server_verified';
}

export type BookStatus = 'reading' | 'want_to_read' | 'completed' | 'paused';

export type EpicMode = 'next_book' | 'current_book';

export type EpicStatus = 'active' | 'completed' | 'discarded';

export type EpicWorkflowState =
  | 'offered'
  | 'accepted'
  | 'linked'
  | 'in_progress'
  | 'eligible'
  | 'completed'
  | 'cancelled';

export type EpicValidationType = 'objective' | 'subjective' | 'hybrid';

export type EpicObjectiveRule =
  | 'short_book_under_200'
  | 'reach_half_or_50_pages'
  | 'book_completed'
  | 'genre_novelty';

export interface EpicValidationInput {
  confirmed?: boolean;
  justification?: string;
}

export type TileKind =
  | 'start'
  | 'normal'
  | 'challenge'
  | 'fountain'
  | 'chest'
  | 'portal'
  | 'tavern'
  | 'observatory'
  | 'finish';

export interface PawnDefinition {
  id: PawnId;
  name: string;
  archetype: string;
  trait: string;
  color: string;
  accentHex: string;
  imagePath: string;
  tier?: 'free' | 'premium';
}

/** Multiplayer-ready marker descriptor for rendering one or multiple pawns on any tile */
export interface JourneyPlayerMarker {
  id: string;
  name: string;
  pawnId: PawnId;
  tileIndex: number;
  isCurrentUser?: boolean;
  lapsCompleted?: number;
  totalSteps?: number;
  routeVersion?: BoardRouteVersion;
  territoryName?: string;
  role?: 'founder' | 'member';
  updatedAt?: string;
  /** False when a newly joined club member has not yet published their first shared position */
  hasPublishedProgress?: boolean;
}

export interface PlayerProfile {
  id: string;
  name: string;
  readerTitle: string;
  pawnId: PawnId;
  soundEnabled: boolean;
  demoSpeedTimer: boolean;
  dailyQuickMissionLimit: number;
  createdAt: string;
  updatedAt: string;
}

export type BoardRouteVersion = 'classic_40' | 'expedition_160';

export interface BoardTile {
  index: number; // 1 to 160
  kind: TileKind;
  title: string;
  description: string;
  bonusSteps: number;
  relicUnlockId?: string;
  territoryId?: number;
  segmentNumber?: number;
  isSegmentMilestone?: boolean;
  isTerritoryGate?: boolean;
}

export type SpecialEventCategory =
  | 'tile_event'
  | 'relic'
  | 'territory_complete'
  | 'expedition_complete';

export interface SpecialEventNotice {
  id: string;
  tileIndex: number;
  kind: TileKind;
  title: string;
  description: string;
  bonusSteps: number;
  relicTitle?: string;
  eventCategory?: SpecialEventCategory;
  territoryId?: number;
  territoryName?: string;
}

export interface ActiveMission {
  id: string;
  /** 'roulette' (default when omitted in legacy saves) or 'free_reading' (progressive stopwatch) */
  mode?: MissionMode;
  title: string;
  prompt: string;
  category: MissionCategory;
  /** Fixed roulette target minutes (10|25|40) or effective completed minutes for free_reading */
  durationMinutes: number;
  targetDurationMs?: number;
  isDemoMode?: boolean;
  endedEarlyWithoutReward?: boolean;
  rewardSteps: number;
  /** Highest progressive milestone reached in minutes for free_reading (0..115) */
  achievedMilestoneMinutes?: number;
  /** Ordered list of progressive milestone minute thresholds reached during the session */
  milestonesReached?: number[];
  /** Structured session timeline & clock-integrity metadata ready for future server validation */
  sessionIntegrity?: ReadingSessionIntegrity;
  bookId?: string;
  startBookPage?: number;
  status: MissionStatus;
  accumulatedElapsedMs: number;
  lastResumedAtMs: number | null;
  createdAt: string;
  completedAt?: string;
  /** Valid IANA timezone at the moment of session completion (e.g. 'America/Sao_Paulo') */
  completedTimeZone?: string;
  /** Local completion calendar date (YYYY-MM-DD) in completedTimeZone; prevents duplicate counting across midnight or travel */
  completedDateKey?: string;
  isRewardedDaily: boolean;
}

export type BookFormat = 'book' | 'audiobook';
export type BookRating = 1 | 2 | 3 | 4 | 5;

export interface Book {
  id: string;
  title: string;
  author: string;
  genre: string;
  totalPages: number;
  currentPage: number;
  maxPageReached?: number;
  format?: BookFormat;
  status: BookStatus;
  personalReward: string;
  completionRewardClaimed: boolean;
  epicMissionId?: string;
  epicRewardClaimed: boolean;
  /** Optional HTTPS cover image URL (max 500 chars; never Base64/data:) */
  coverUrl?: string | null;
  /** Optional personal 1-5 star rating (null = unrated; never grants game rewards) */
  rating?: BookRating | null;
  /** Opt-in Etapa S1 flag: when true, projects lean book metadata to active club's sharedBooks subcollection (default false) */
  sharedWithClub?: boolean;
  /** True when registered directly as already read (historical shelf archive; grants zero coins, XP, steps, trophies, or bingo stamps) */
  historicalArchive?: boolean;
  createdAt: string;
  /** ISO timestamp of the latest book detail, progress, cover, or rating edit */
  updatedAt?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface EpicMission {
  id: string;
  mode: EpicMode;
  templateKey?: string;
  title: string;
  description: string;
  challengeRule: string;
  bookId?: string;
  status: EpicStatus;
  workflowState?: EpicWorkflowState;
  validationType?: EpicValidationType;
  requiresBookCompletion?: boolean;
  objectiveRule?: EpicObjectiveRule;
  justificationPrompt?: string;
  baselineBookPage?: number;
  validationConfirmed?: boolean;
  validationNote?: string;
  rewardSteps: number;
  createdAt: string;
  offeredAt?: string;
  acceptedAt?: string;
  linkedAt?: string;
  completedAt?: string;
}

export type BingoCellCategory = 'session' | 'book' | 'manual';

export type BingoAutoRule =
  | 'session_10min'
  | 'session_25min'
  | 'session_40min'
  | 'session_free_reading'
  | 'session_roulette'
  | 'session_exploration'
  | 'session_two_same_day'
  | 'session_two_days'
  | 'session_three_days'
  | 'session_total_60min'
  | 'session_with_book'
  | 'pages_20'
  | 'book_start'
  | 'book_progress_update'
  | 'book_quarter'
  | 'book_half'
  | 'book_three_quarters'
  | 'book_finish'
  | 'book_rate'
  | 'book_add_library'
  | 'book_two_sessions_same_book';

export interface BingoCell {
  id: string;
  row: number;
  col: number;
  prompt: string;
  category?: BingoCellCategory;
  autoVerifiable?: boolean;
  autoRule?: BingoAutoRule;
  eligible?: boolean;
  eligibleAt?: string;
  eligibleReason?: string;
  eligibleEventKey?: string;
  marked: boolean;
  markedAt?: string;
  bookId?: string;
  rewardClaimed: boolean;
}

export interface BingoBoard {
  id: string;
  roundNumber: number;
  startedAt?: string;
  cells: BingoCell[];
  completedLineIds: string[];
  fullCardRewardClaimed: boolean;
}

export interface TrophyDefinition {
  id: string;
  title: string;
  description: string;
  category: 'journey' | 'reading' | 'bingo' | 'relic';
  iconKind:
    | 'compass'
    | 'book'
    | 'crown'
    | 'flame'
    | 'star'
    | 'grid'
    | 'key'
    | 'lantern'
    | 'scroll'
    | 'trophy';
}

export interface TrophyUnlock {
  trophyId: string;
  unlockedAt: string;
}

export interface PersonalRewardRecord {
  id: string;
  title: string;
  bookId?: string;
  bookTitle?: string;
  unlocked: boolean;
  claimed: boolean;
  unlockedAt?: string;
  claimedAt?: string;
  /** Marks reward text private so future multiplayer clubs only display a generic gift icon */
  isPrivate?: boolean;
}

export type JourneyAchievementKind =
  | 'bingo_stamp'
  | 'trophy'
  | 'relic'
  | 'personal_reward'
  | 'territory_milestone'
  | 'lap_milestone'
  | 'virtual_collectible';

export interface JourneyAchievementRecord {
  id: string;
  playerId: string;
  kind: JourneyAchievementKind;
  sourceId: string;
  title: string;
  description: string;
  /** Tile index (1..160 in v6, or 1..40 in classic route), or null when historical position is unknown */
  tileIndex: number | null;
  /** 1-based lap number when obtained, or null when historical lap is unknown */
  lapNumber: number | null;
  unlockedAt: string;
  /** Route version where the achievement was originally earned ('classic_40' vs 'expedition_160') */
  routeVersion?: BoardRouteVersion;
  /** Original 1..40 tile index preserved for achievements earned before the 160-tile expansion */
  legacyTileIndex?: number | null;
  isPrivate?: boolean;
  bingoBoardId?: string;
  bingoRoundNumber?: number;
  bookId?: string;
  bookTitle?: string;
  missionId?: string;
  stepsAwarded?: number;
  conditionLabel?: string;
  visualVariant?: string;
}

export type ChallengeDiscoveryStatus =
  | 'discovered'
  | 'saved'
  | 'ignored'
  | 'stamped';

export interface ChallengeTileDiscovery {
  id: string;
  playerId: string;
  tileIndex: number;
  lapNumber: number;
  bingoBoardId: string;
  bingoRoundNumber: number;
  bingoCellId: string;
  discoveredAt: string;
  status: ChallengeDiscoveryStatus;
}

export interface PendingChallengeOffer {
  discoveryId: string;
  tileIndex: number;
  lapNumber: number;
  bingoBoardId: string;
  bingoRoundNumber: number;
  bingoCellId: string;
}

export interface AdventureLogEntry {
  id: string;
  timestamp: string;
  kind: 'mission' | 'book' | 'epic' | 'bingo' | 'event' | 'trophy';
  title: string;
  details: string;
  stepsDelta: number;
  tileIndex?: number;
  lapNumber?: number;
  achievementId?: string;
}

export type RewardSource =
  | 'mission'
  | 'book'
  | 'epic'
  | 'bingo_cell'
  | 'bingo_line'
  | 'bingo_full'
  | 'tile_event'
  | 'club_challenge';

export interface RewardLedgerEntry {
  id: string;
  operationId: string;
  source: RewardSource;
  sourceId: string;
  title: string;
  stepsAwarded: number;
  fromTile: number;
  toTile: number;
  createdAt: string;
}

export interface BoardState {
  currentTile: number; // 1..160 (v6) or 1..40 (legacy)
  previousTile: number; // for step-by-step animation
  /** Historical accumulated steps across all laps and route versions (never reduced on migration) */
  totalSteps: number;
  /** Steps advanced within the current 160-tile expedition lap (0..160) */
  expeditionSteps?: number;
  /** Total completed circuits/laps (preserved monotonically across migration) */
  lapsCompleted: number;
  /** Active board route identifier ('expedition_160' in v6) */
  routeVersion?: BoardRouteVersion;
  /** Active route board length (160 in v6) */
  boardLength?: number;
  /** Territory IDs (1..4) completed in the current 160-tile expedition lap */
  completedTerritoriesThisLap?: number[];
  /** Number of classic 40-tile laps completed prior to v6 migration */
  legacyClassicLapsCompleted?: number;
  /** Exact 1..40 tile position the player occupied when migrated from classic_40 -> expedition_160 */
  legacyClassicTileBeforeMigration?: number | null;
  /** Provenance marker when migrated from an earlier route version */
  migratedFromRouteVersion?: BoardRouteVersion | null;
  claimedTileEventsThisLap: number[];
  pendingEvents: SpecialEventNotice[];
  /** @deprecated Legacy v1 field migrated automatically to pendingEvents */
  pendingEvent?: SpecialEventNotice | null;
}

export interface DailyProgress {
  dateKey: string; // YYYY-MM-DD local
  rewardedQuickMissionsCount: number;
}

export interface MissionCompletionReceipt {
  missionId: string;
  missionMode?: MissionMode;
  missionTitle: string;
  category: MissionCategory;
  elapsedMs: number;
  stepsEarned: number;
  achievedMilestoneMinutes?: number;
  milestonesReached?: number[];
  dailyLimitReached?: boolean;
  clockDriftSuspected?: boolean;
  isDemoMode?: boolean;
  endedEarlyWithoutReward: boolean;
  bookId?: string;
  bookTitle?: string;
  bookAuthor?: string;
  bookFormat?: BookFormat;
  previousPage?: number;
  totalPages?: number;
  pageUpdateSubmitted: boolean;
  updatedToPage?: number;
  newlyEligibleBingoPrompts: string[];
  newlyUnlockedTrophyTitles: string[];
}

export interface BookCompletionCelebration {
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  bookSteps: number;
  epicTitle?: string;
  epicStepsAwarded: number;
  newlyEligibleEpicTitles?: string[];
  newlyEligibleBingoPrompts: string[];
  unlockedPersonalRewards: { id: string; title: string }[];
  unlockedTrophies: { id: string; title: string }[];
}

export interface GameSaveData {
  version: number;
  onboarded: boolean;
  profile: PlayerProfile;
  board: BoardState;
  dailyProgress: DailyProgress;
  activeMission: ActiveMission | null;
  missionHistory: ActiveMission[];
  books: Book[];
  epicMissions: EpicMission[];
  bingo: BingoBoard;
  usedBingoEventKeys: string[];
  unlockedTrophies: TrophyUnlock[];
  personalRewards: PersonalRewardRecord[];
  journeyAchievements: JourneyAchievementRecord[];
  challengeTileDiscoveries: ChallengeTileDiscovery[];
  pendingChallengeOffer: PendingChallengeOffer | null;
  adventureLog: AdventureLogEntry[];
  processedOperationIds: string[];
  rewardLedger: RewardLedgerEntry[];
}

export type CloudSyncStatus =
  | 'signed_out'
  | 'connecting'
  | 'synced'
  | 'syncing'
  | 'conflict'
  | 'error';

export interface CloudAuthUser {
  uid: string;
  displayName: string;
  email: string | null;
  photoURL: string | null;
  emailVerified: boolean;
}

export type CloudConflictKind = 'import_offer' | 'conflict' | 'remote_reset_conflict';

export interface CloudLocalConflict {
  kind: CloudConflictKind;
  user: CloudAuthUser;
  cloudSave: GameSaveData;
  localSave: GameSaveData;
  localFingerprint: string;
  cloudMigratedFromLocal: boolean;
  cloudDocExists: boolean;
  cloudRevision: number;
}


