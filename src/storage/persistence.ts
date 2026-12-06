import type { ActiveMission, GameSaveData } from '@/src/types/game';
import type { CoinWalletState } from '@/src/types/coins';
import {
  createDefaultFreeEntitlement,
  resolveUserPlanEntitlement,
  type UserPlanEntitlement,
} from '@/src/types/plan';
import { isMultiClubCreator } from '@/src/types/club';
import {
  CURRENT_SAVE_VERSION,
  computeMissionElapsedMs,
  createDefaultSaveData,
  migrateSaveData,
} from '@/src/engine/gameEngine';
import {
  createDefaultCoinWallet,
  sanitizeCoinWallet,
} from '@/src/engine/coinEconomy';
import {
  detectDeviceIanaTimeZone,
  extractArchivedSessionsFromHistory,
  isValidDateKey,
  isValidIanaTimeZone,
  type ArchivedReadingSession,
} from '@/src/engine/readingStreak';

const STORAGE_NAMESPACE = 'aventura_entre_paginas';
const ACTIVE_ACCOUNT_KEY = `${STORAGE_NAMESPACE}:active_player_id`;
export const DEFAULT_PLAYER_ID = 'local_reader';

function getPlayerStorageKey(playerId: string): string {
  return `${STORAGE_NAMESPACE}:save:${playerId}`;
}

function getMergedLocalMarkerKey(uid: string): string {
  return `${STORAGE_NAMESPACE}:cloud_merged_local:${uid}`;
}

function getPreMigrationBackupKey(playerId: string): string {
  return `${STORAGE_NAMESPACE}:backup_pre_v${CURRENT_SAVE_VERSION}:${playerId}`;
}

function getPreDemoBackupKey(playerId: string): string {
  return `${STORAGE_NAMESPACE}:pre_demo_backup:${playerId}`;
}

export function getActivePlayerId(): string {
  try {
    return localStorage.getItem(ACTIVE_ACCOUNT_KEY) || DEFAULT_PLAYER_ID;
  } catch {
    return DEFAULT_PLAYER_ID;
  }
}

export function setActivePlayerId(playerId: string): void {
  try {
    localStorage.setItem(ACTIVE_ACCOUNT_KEY, playerId);
  } catch {
    // ignore storage restriction
  }
}

export function loadGameSave(playerId = getActivePlayerId()): GameSaveData {
  try {
    const raw = localStorage.getItem(getPlayerStorageKey(playerId));
    if (!raw) {
      return createDefaultSaveData(playerId);
    }
    const parsed = JSON.parse(raw) as Partial<GameSaveData>;
    if (!parsed || typeof parsed !== 'object' || !parsed.profile) {
      return createDefaultSaveData(playerId);
    }

    const sourceVersion = Number(parsed.version) || 1;
    if (sourceVersion < CURRENT_SAVE_VERSION) {
      // Save untouched pre-migration snapshot before migrating
      try {
        if (!localStorage.getItem(getPreMigrationBackupKey(playerId))) {
          localStorage.setItem(getPreMigrationBackupKey(playerId), raw);
        }
      } catch {
        // ignore quota errors on backup
      }
    }

    const migrated = migrateSaveData(parsed, playerId);
    if (sourceVersion < CURRENT_SAVE_VERSION) {
      saveGameData(migrated);
    }
    return migrated;
  } catch {
    return createDefaultSaveData(playerId);
  }
}

export function saveGameData(data: GameSaveData): void {
  try {
    const playerId = data.profile.id || DEFAULT_PLAYER_ID;
    setActivePlayerId(playerId);
    localStorage.setItem(getPlayerStorageKey(playerId), JSON.stringify(data));
  } catch {
    // ignore quota errors gracefully
  }
}

export function clearGameSave(playerId = getActivePlayerId()): GameSaveData {
  clearArchivedReadingSessions(playerId);
  clearCoinWallet(playerId);
  const fresh = createDefaultSaveData(playerId);
  saveGameData(fresh);
  return fresh;
}

export function savePreDemoBackup(data: GameSaveData): void {
  try {
    const playerId = data.profile.id || DEFAULT_PLAYER_ID;
    if (!localStorage.getItem(getPreDemoBackupKey(playerId))) {
      localStorage.setItem(getPreDemoBackupKey(playerId), exportSaveAsJson(data));
    }
  } catch {
    // ignore storage error
  }
}

export function hasPreDemoBackup(playerId = getActivePlayerId()): boolean {
  try {
    return Boolean(localStorage.getItem(getPreDemoBackupKey(playerId)));
  } catch {
    return false;
  }
}

export function restorePreDemoBackup(
  playerId = getActivePlayerId()
): GameSaveData | null {
  try {
    const raw = localStorage.getItem(getPreDemoBackupKey(playerId));
    if (!raw) return null;
    const restored = parseImportedSave(raw);
    if (!restored) return null;
    restored.profile.demoSpeedTimer = false;
    saveGameData(restored);
    localStorage.removeItem(getPreDemoBackupKey(playerId));
    return restored;
  } catch {
    return null;
  }
}

export function clearPreDemoBackup(playerId = getActivePlayerId()): void {
  try {
    localStorage.removeItem(getPreDemoBackupKey(playerId));
  } catch {
    // ignore
  }
}

export function exportSaveAsJson(data: GameSaveData): string {
  // Freeze any running timer at exact export timestamp so restoring later preserves exact elapsed ms
  let snapshot = data;
  if (data.activeMission && data.activeMission.status === 'running') {
    const elapsed = computeMissionElapsedMs(data.activeMission, Date.now());
    snapshot = {
      ...data,
      activeMission: {
        ...data.activeMission,
        status: 'paused',
        accumulatedElapsedMs: elapsed,
        lastResumedAtMs: null,
      },
    };
  }
  return JSON.stringify(snapshot, null, 2);
}

export function parseImportedSave(jsonText: string): GameSaveData | null {
  try {
    const parsed = JSON.parse(jsonText) as Partial<GameSaveData>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.profile ||
      !parsed.board ||
      !Array.isArray(parsed.books)
    ) {
      return null;
    }
    return migrateSaveData(parsed, parsed.profile.id || DEFAULT_PLAYER_ID);
  } catch {
    return null;
  }
}

export function loadExistingLocalSave(
  playerId = DEFAULT_PLAYER_ID
): GameSaveData | null {
  try {
    const raw = localStorage.getItem(getPlayerStorageKey(playerId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GameSaveData>;
    if (!parsed || typeof parsed !== 'object' || !parsed.profile) {
      return null;
    }
    return migrateSaveData(parsed, playerId);
  } catch {
    return null;
  }
}

export function getLocalSaveFingerprint(save: GameSaveData): string {
  return [
    save.onboarded ? '1' : '0',
    save.board.totalSteps,
    save.board.currentTile,
    save.books.length,
    save.missionHistory.length,
    save.processedOperationIds.length,
    save.epicMissions.length,
    save.unlockedTrophies.length,
    save.journeyAchievements?.length ?? 0,
    save.challengeTileDiscoveries?.length ?? 0,
    save.activeMission?.id || 'none',
    save.profile.updatedAt || '',
  ].join(':');
}

export function getMergedLocalFingerprintForUid(uid: string): string | null {
  try {
    return localStorage.getItem(getMergedLocalMarkerKey(uid));
  } catch {
    return null;
  }
}

export function markLocalFingerprintMergedForUid(
  uid: string,
  fingerprint: string
): void {
  try {
    localStorage.setItem(getMergedLocalMarkerKey(uid), fingerprint);
  } catch {
    // ignore storage errors
  }
}

function getPreCloudMigrationBackupKey(uid: string): string {
  return `${STORAGE_NAMESPACE}:backup_pre_cloud_sync:${uid}`;
}

const LOCAL_CLAIMED_META_KEY = `${STORAGE_NAMESPACE}:local_guest_claimed_meta`;

export interface LocalGuestClaimedMeta {
  uid: string;
  fingerprint: string;
  claimedAt: string;
}

/**
 * Creates an untouched pre-cloud-migration backup of the local save before any
 * cloud merge/import occurs for a given UID. Never overwrites an existing backup.
 */
export function savePreCloudMigrationBackup(
  uid: string,
  localSave: GameSaveData
): boolean {
  try {
    const key = getPreCloudMigrationBackupKey(uid);
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, exportSaveAsJson(localSave));
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function hasPreCloudMigrationBackup(uid: string): boolean {
  try {
    return Boolean(localStorage.getItem(getPreCloudMigrationBackupKey(uid)));
  } catch {
    return false;
  }
}

export function getLocalGuestClaimedMeta(): LocalGuestClaimedMeta | null {
  try {
    const raw = localStorage.getItem(LOCAL_CLAIMED_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalGuestClaimedMeta>;
    if (!parsed.uid || !parsed.fingerprint) return null;
    return {
      uid: String(parsed.uid),
      fingerprint: String(parsed.fingerprint),
      claimedAt: String(parsed.claimedAt || ''),
    };
  } catch {
    return null;
  }
}

/**
 * Records which UID imported the current guest local_reader snapshot so that
 * a different Google account logging into the same browser does not accidentally
 * inherit another person's previously migrated guest progress.
 */
export function markLocalGuestClaimedByUid(
  uid: string,
  fingerprint: string
): void {
  try {
    const meta: LocalGuestClaimedMeta = {
      uid,
      fingerprint,
      claimedAt: new Date().toISOString(),
    };
    localStorage.setItem(LOCAL_CLAIMED_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage errors
  }
}

function getPendingCloudSyncKey(uid: string): string {
  return `${STORAGE_NAMESPACE}:pending_cloud_sync:${uid}`;
}

export function setPendingCloudSyncFlag(uid: string, pending: boolean): void {
  try {
    const key = getPendingCloudSyncKey(uid);
    if (pending) {
      localStorage.setItem(key, '1');
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

export function hasPendingCloudSyncFlag(uid: string): boolean {
  try {
    return localStorage.getItem(getPendingCloudSyncKey(uid)) === '1';
  } catch {
    return false;
  }
}

export interface StoredImportBackupSnapshot {
  savedAt: string;
  json: string;
}

export interface PreImportBackupPair {
  local: StoredImportBackupSnapshot | null;
  remote: StoredImportBackupSnapshot | null;
}

function getPreImportLocalBackupKey(uid: string): string {
  return `${STORAGE_NAMESPACE}:backup_pre_import_local:${uid}`;
}

function getPreImportRemoteBackupKey(uid: string): string {
  return `${STORAGE_NAMESPACE}:backup_pre_import_remote:${uid}`;
}

/**
 * Persists non-destructive backups of BOTH the local/imported candidate and the
 * remote cloud snapshot immediately before any explicit cloud import or merge.
 * Keeps existing pre-cloud backups untouched and stores the latest pre-import pair.
 */
export function savePreImportBackupPair(
  uid: string,
  localCandidate: GameSaveData,
  remoteSnapshot: GameSaveData | null
): { localSaved: boolean; remoteSaved: boolean } {
  const savedAt = new Date().toISOString();
  let localSaved = false;
  let remoteSaved = false;

  savePreCloudMigrationBackup(uid, localCandidate);

  try {
    const localPayload: StoredImportBackupSnapshot = {
      savedAt,
      json: exportSaveAsJson(localCandidate),
    };
    localStorage.setItem(
      getPreImportLocalBackupKey(uid),
      JSON.stringify(localPayload)
    );
    localSaved = true;
  } catch {
    // ignore storage quota errors gracefully
  }

  if (remoteSnapshot) {
    try {
      const remotePayload: StoredImportBackupSnapshot = {
        savedAt,
        json: exportSaveAsJson(remoteSnapshot),
      };
      localStorage.setItem(
        getPreImportRemoteBackupKey(uid),
        JSON.stringify(remotePayload)
      );
      remoteSaved = true;
    } catch {
      // ignore storage quota errors gracefully
    }
  }

  return { localSaved, remoteSaved };
}

export function getPreImportBackupPair(uid: string): PreImportBackupPair {
  const readSlot = (key: string): StoredImportBackupSnapshot | null => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<StoredImportBackupSnapshot>;
      if (typeof parsed?.json === 'string' && parsed.json.length > 0) {
        return {
          savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
          json: parsed.json,
        };
      }
      return null;
    } catch {
      return null;
    }
  };

  return {
    local: readSlot(getPreImportLocalBackupKey(uid)),
    remote: readSlot(getPreImportRemoteBackupKey(uid)),
  };
}

export function hasPreImportBackups(uid: string): boolean {
  const pair = getPreImportBackupPair(uid);
  return Boolean(pair.local || pair.remote || hasPreCloudMigrationBackup(uid));
}

export interface RawLocalSaveSlot {
  slotId: string;
  label: string;
  description: string;
  rawJson: string;
}

/**
 * Inspects known Lendora localStorage keys in the current browser origin
 * without modifying any stored data.
 */
export function readLocalSaveSlotsForImport(activeUid: string): RawLocalSaveSlot[] {
  const slots: Array<{
    slotId: string;
    key: string;
    label: string;
    description: string;
  }> = [
    {
      slotId: 'local_reader',
      key: getPlayerStorageKey(DEFAULT_PLAYER_ID),
      label: 'Progresso local deste navegador',
      description: 'Aventura jogada no modo local (sem conta Google) nesta origem.',
    },
    {
      slotId: 'pre_cloud_backup',
      key: getPreCloudMigrationBackupKey(activeUid),
      label: 'Backup automático pré-nuvem',
      description: 'Cópia de segurança criada automaticamente antes da conexão com o Google.',
    },
    {
      slotId: 'pre_v5_local_backup',
      key: getPreMigrationBackupKey(DEFAULT_PLAYER_ID),
      label: 'Backup automático anterior à versão 5 (local)',
      description: 'Cópia preservada automaticamente antes da migração de schema.',
    },
    {
      slotId: 'pre_v5_uid_backup',
      key: getPreMigrationBackupKey(activeUid),
      label: 'Backup automático anterior à versão 5 (conta)',
      description: 'Cópia preservada da conta antes da migração para a versão 5.',
    },
    {
      slotId: 'pre_demo_local_backup',
      key: getPreDemoBackupKey(DEFAULT_PLAYER_ID),
      label: 'Backup pré-Modo Demonstração (local)',
      description: 'Estado salvo antes de ativar o Modo Demonstração no modo local.',
    },
    {
      slotId: 'pre_demo_uid_backup',
      key: getPreDemoBackupKey(activeUid),
      label: 'Backup pré-Modo Demonstração (conta)',
      description: 'Estado salvo antes de ativar o Modo Demonstração nesta conta.',
    },
  ];

  const found: RawLocalSaveSlot[] = [];
  for (const slot of slots) {
    try {
      const rawJson = localStorage.getItem(slot.key);
      if (rawJson && rawJson.trim().startsWith('{')) {
        found.push({
          slotId: slot.slotId,
          label: slot.label,
          description: slot.description,
          rawJson,
        });
      }
    } catch {
      // ignore restricted storage access
    }
  }
  return found;
}

// =============================================================================
// Reading Streak Local Preferences & Overflow Archive (Etapa B2)
// =============================================================================

const MAX_ARCHIVED_READING_SESSIONS = 2000;

function getPlayerTimeZoneKey(playerId: string): string {
  return `${STORAGE_NAMESPACE}:iana_tz:${playerId}`;
}

function getReadingArchiveKey(playerId: string): string {
  return `${STORAGE_NAMESPACE}:reading_archive:${playerId}`;
}

/**
 * Returns the player's stable persisted IANA time zone.
 * On first use, detects the device's IANA time zone and stores it cleanly
 * (never hardcoding Brasília).
 */
export function getPersistedPlayerTimeZone(
  playerId = getActivePlayerId()
): string {
  try {
    const stored = localStorage.getItem(getPlayerTimeZoneKey(playerId));
    if (isValidIanaTimeZone(stored)) {
      return stored;
    }
    const detected = detectDeviceIanaTimeZone();
    localStorage.setItem(getPlayerTimeZoneKey(playerId), detected);
    return detected;
  } catch {
    return detectDeviceIanaTimeZone();
  }
}

export function setPersistedPlayerTimeZone(
  playerId: string,
  timeZone: string
): string {
  const safeTz = isValidIanaTimeZone(timeZone)
    ? timeZone
    : detectDeviceIanaTimeZone();
  try {
    localStorage.setItem(getPlayerTimeZoneKey(playerId), safeTz);
  } catch {
    // ignore storage restriction
  }
  return safeTz;
}

/**
 * Loads locally archived completed reading sessions (deduplicated by session ID)
 * to preserve older days beyond the 60-session Firestore missionHistory window.
 */
export function loadArchivedReadingSessions(
  playerId = getActivePlayerId()
): ArchivedReadingSession[] {
  try {
    const raw = localStorage.getItem(getReadingArchiveKey(playerId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: ArchivedReadingSession[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      if (typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue;
      if (typeof item.completedAt !== 'string' || !item.completedAt) continue;
      if (item.isDemoMode) continue;
      const ms = Number(item.effectiveElapsedMs);
      if (!Number.isFinite(ms) || ms <= 0) continue;
      seen.add(item.id);
      out.push({
        id: item.id,
        completedAt: item.completedAt,
        ...(isValidIanaTimeZone(item.completedTimeZone)
          ? { completedTimeZone: item.completedTimeZone }
          : {}),
        ...(isValidDateKey(item.completedDateKey)
          ? { completedDateKey: item.completedDateKey }
          : {}),
        effectiveElapsedMs: Math.floor(ms),
        mode: item.mode === 'free_reading' ? 'free_reading' : 'roulette',
        isDemoMode: false,
        ...(item.clockDriftSuspected ? { clockDriftSuspected: true } : {}),
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Idempotently merges completed sessions from missionHistory into the local
 * browser archive keyed by session.id so minutes are never duplicated and
 * historical days remain intact even after > 60 sessions.
 */
export function syncArchivedReadingSessions(
  playerId: string,
  missionHistory: ActiveMission[],
  fallbackTimeZone: string
): ArchivedReadingSession[] {
  const existing = loadArchivedReadingSessions(playerId);
  const incoming = extractArchivedSessionsFromHistory(
    missionHistory,
    fallbackTimeZone
  );

  const byId = new Map<string, ArchivedReadingSession>();
  for (const item of existing) {
    byId.set(item.id, item);
  }
  let changed = false;
  for (const item of incoming) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
      changed = true;
    }
  }

  const merged = Array.from(byId.values())
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
    .slice(0, MAX_ARCHIVED_READING_SESSIONS);

  if (changed) {
    try {
      localStorage.setItem(getReadingArchiveKey(playerId), JSON.stringify(merged));
    } catch {
      // ignore storage quota errors gracefully
    }
  }

  return merged;
}

export function clearArchivedReadingSessions(
  playerId = getActivePlayerId()
): void {
  try {
    localStorage.removeItem(getReadingArchiveKey(playerId));
  } catch {
    // ignore storage restriction
  }
}

// =============================================================================
// Internal Reading Coins & Rewards Wallet (localStorage per player, 0 Firestore ops)
// Preserves GameSaveData v6 (19 keys) and Spark plan limits 100% intact.
// =============================================================================

function resolveCoinPlayerId(playerId?: string): string {
  const trimmed = (playerId ?? '').trim();
  return trimmed || DEFAULT_PLAYER_ID;
}

export function getCoinWalletStorageKey(playerId: string): string {
  const safeId = resolveCoinPlayerId(playerId);
  return `${STORAGE_NAMESPACE}:coin_wallet:${safeId}`;
}

export function loadCoinWallet(
  playerId = getActivePlayerId()
): CoinWalletState {
  const safeId = resolveCoinPlayerId(playerId);
  try {
    const raw = localStorage.getItem(getCoinWalletStorageKey(safeId));
    if (!raw) return createDefaultCoinWallet(safeId);
    const parsed = JSON.parse(raw);
    return sanitizeCoinWallet(parsed, safeId);
  } catch {
    return createDefaultCoinWallet(safeId);
  }
}

export function saveCoinWallet(
  wallet: CoinWalletState,
  playerId = wallet.playerId || getActivePlayerId()
): CoinWalletState {
  const safeId = resolveCoinPlayerId(playerId);
  const sanitized = sanitizeCoinWallet(wallet, safeId);
  try {
    localStorage.setItem(
      getCoinWalletStorageKey(safeId),
      JSON.stringify(sanitized)
    );
  } catch {
    // ignore storage quota errors gracefully
  }
  return sanitized;
}

export function clearCoinWallet(playerId = getActivePlayerId()): void {
  const safeId = resolveCoinPlayerId(playerId);
  try {
    localStorage.removeItem(getCoinWalletStorageKey(safeId));
  } catch {
    // ignore storage restriction
  }
}

// =============================================================================
// Cached Verified Plan Entitlement (localStorage per UID, 0 Firestore ops)
// Eliminates temporary Free-tier visual flash of Premium colors/accessories on
// startup while Firestore server verification completes in the background.
// =============================================================================

export function getPlanEntitlementCacheKey(uid: string): string {
  return `${STORAGE_NAMESPACE}:plan_entitlement:${uid}`;
}

export function loadCachedPlanEntitlement(
  playerId?: string | null
): UserPlanEntitlement {
  const safeId = (playerId ?? '').trim();
  if (!safeId || safeId === DEFAULT_PLAYER_ID) {
    return createDefaultFreeEntitlement();
  }
  if (isMultiClubCreator(safeId)) {
    return resolveUserPlanEntitlement(safeId, null);
  }
  try {
    const raw = localStorage.getItem(getPlanEntitlementCacheKey(safeId));
    if (!raw) return createDefaultFreeEntitlement();
    const parsed = JSON.parse(raw) as Partial<UserPlanEntitlement> | null;
    if (!parsed || typeof parsed !== 'object') {
      return createDefaultFreeEntitlement();
    }
    if (parsed.tier !== 'premium' && parsed.tier !== 'free') {
      return createDefaultFreeEntitlement();
    }
    const validSource: UserPlanEntitlement['source'] =
      parsed.source === 'creator_override' ||
      parsed.source === 'manual_admin' ||
      parsed.source === 'founder_grant' ||
      parsed.source === 'beta_gift' ||
      parsed.source === 'default'
        ? parsed.source
        : parsed.tier === 'premium'
        ? 'manual_admin'
        : 'default';
    return {
      tier: parsed.tier,
      source: validSource,
      updatedAt:
        typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
      note: typeof parsed.note === 'string' ? parsed.note : null,
      updatedByUid:
        typeof parsed.updatedByUid === 'string' ? parsed.updatedByUid : null,
      isCreatorOverride: Boolean(parsed.isCreatorOverride),
    };
  } catch {
    return createDefaultFreeEntitlement();
  }
}

export function saveCachedPlanEntitlement(
  playerId: string,
  entitlement: UserPlanEntitlement
): void {
  const safeId = (playerId ?? '').trim();
  if (!safeId || safeId === DEFAULT_PLAYER_ID) return;
  try {
    localStorage.setItem(
      getPlanEntitlementCacheKey(safeId),
      JSON.stringify({
        tier: entitlement.tier === 'premium' ? 'premium' : 'free',
        source: entitlement.source,
        updatedAt: entitlement.updatedAt ?? null,
        note: entitlement.note ?? null,
        updatedByUid: entitlement.updatedByUid ?? null,
        isCreatorOverride: Boolean(entitlement.isCreatorOverride),
      })
    );
  } catch {
    // ignore storage quota errors gracefully
  }
}

export function clearCachedPlanEntitlement(playerId: string): void {
  const safeId = (playerId ?? '').trim();
  if (!safeId || safeId === DEFAULT_PLAYER_ID) return;
  try {
    localStorage.removeItem(getPlanEntitlementCacheKey(safeId));
  } catch {
    // ignore storage restriction
  }
}






