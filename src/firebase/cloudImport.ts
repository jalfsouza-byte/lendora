import {
  CURRENT_SAVE_VERSION,
  hasUnmergedBookEdits,
  mergeLocalAndCloudSaves,
  migrateSaveData,
} from '@/src/engine/gameEngine';
import {
  getLocalSaveFingerprint,
  readLocalSaveSlotsForImport,
} from '@/src/storage/persistence';
import type { GameSaveData, PawnId } from '@/src/types/game';
import {
  estimateCloudPayloadBytes,
  sanitizeGameSaveForCloud,
} from './payloadSanitizer';

export interface SaveProgressSummary {
  playerName: string;
  pawnId: PawnId;
  onboarded: boolean;
  currentTile: number;
  lapsCompleted: number;
  totalSteps: number;
  booksCount: number;
  completedBooksCount: number;
  completedMissionsCount: number;
  bingoMarkedCount: number;
  stampsCount: number;
  trophiesCount: number;
  relicsCount: number;
  personalRewardsCount: number;
  unlockedPersonalRewardsCount: number;
  epicsCount: number;
  rewardLedgerCount: number;
  processedOpsCount: number;
  updatedAt: string;
}

export type CloudImportRelationship =
  | 'candidate_empty'
  | 'cloud_effectively_empty'
  | 'already_synced'
  | 'conflict';

export interface LocalImportCandidate {
  id: string;
  sourceKind: 'local_slot' | 'json_file';
  label: string;
  description: string;
  sourceVersion: number;
  fingerprint: string;
  saveData: GameSaveData;
  summary: SaveProgressSummary;
}

export type ParseImportBackupResult =
  | {
      ok: true;
      sourceVersion: number;
      saveData: GameSaveData;
      summary: SaveProgressSummary;
      fingerprint: string;
      payloadBytes: number;
    }
  | {
      ok: false;
      error: string;
    };

const MAX_IMPORT_JSON_BYTES = 950_000;

/**
 * Multi-dimensional summary of a save state across books, steps, completed missions,
 * stamps, trophies, relics, and personal rewards.
 */
export function summarizeSaveProgress(save: GameSaveData): SaveProgressSummary {
  const completedBooksCount = save.books.filter(
    (b) => b.status === 'completed'
  ).length;
  const completedMissionsCount = save.missionHistory.filter(
    (m) => m.status === 'completed'
  ).length;
  const bingoMarkedCount = save.bingo.cells.filter((c) => c.marked).length;
  const stampAchievementsCount = (save.journeyAchievements || []).filter(
    (a) => a.kind === 'bingo_stamp'
  ).length;
  const relicsCount = (save.journeyAchievements || []).filter(
    (a) => a.kind === 'relic'
  ).length;
  const unlockedPersonalRewardsCount = save.personalRewards.filter(
    (r) => r.unlocked
  ).length;

  return {
    playerName: save.profile.name.trim() || 'Leitor Aventureiro',
    pawnId: save.profile.pawnId,
    onboarded: Boolean(save.onboarded),
    currentTile: save.board.currentTile,
    lapsCompleted: save.board.lapsCompleted,
    totalSteps: save.board.totalSteps,
    booksCount: save.books.length,
    completedBooksCount,
    completedMissionsCount,
    bingoMarkedCount,
    stampsCount: Math.max(stampAchievementsCount, bingoMarkedCount),
    trophiesCount: save.unlockedTrophies.length,
    relicsCount,
    personalRewardsCount: save.personalRewards.length,
    unlockedPersonalRewardsCount,
    epicsCount: save.epicMissions.length,
    rewardLedgerCount: save.rewardLedger.length,
    processedOpsCount: save.processedOperationIds.length,
    updatedAt: save.profile.updatedAt || '',
  };
}

/**
 * Determines whether a save contains actual substantive gameplay progress.
 * Crucially, a bare `onboarded: true` shell with 0 books, 0 steps, 0 missions,
 * 0 trophies, 0 stamps, and 0 rewards returns `false` so an empty initial cloud
 * document does NOT falsely look like a populated adventure.
 */
export function hasSubstantiveProgress(save: GameSaveData | null | undefined): boolean {
  if (!save) return false;
  return Boolean(
    save.board.totalSteps > 0 ||
      save.board.lapsCompleted > 0 ||
      save.books.length > 0 ||
      save.missionHistory.length > 0 ||
      save.activeMission !== null ||
      save.epicMissions.length > 0 ||
      save.unlockedTrophies.length > 0 ||
      save.personalRewards.length > 0 ||
      (save.journeyAchievements?.length ?? 0) > 0 ||
      (save.challengeTileDiscoveries?.length ?? 0) > 0 ||
      save.rewardLedger.length > 0 ||
      save.processedOperationIds.length > 0 ||
      save.bingo.cells.some((c) => c.marked || c.eligible)
  );
}

/**
 * Checks across ALL game dimensions (not just steps) whether `candidateSave`
 * contains progress that is not yet present in `cloudSave`.
 */
export function hasUnmergedSubstantiveProgress(
  cloudSave: GameSaveData,
  candidateSave: GameSaveData
): boolean {
  if (!hasSubstantiveProgress(candidateSave)) return false;
  if (!hasSubstantiveProgress(cloudSave)) return true;

  // 1. Books (new books, higher page progress, completed status, or newer metadata edits)
  const cloudBookMap = new Map(cloudSave.books.map((b) => [b.id, b]));
  for (const lb of candidateSave.books) {
    const cb = cloudBookMap.get(lb.id);
    if (!cb) return true;
    if (hasUnmergedBookEdits(cb, lb)) {
      return true;
    }
  }

  // 2. Mission history & active mission
  const cloudMissionIds = new Set(cloudSave.missionHistory.map((m) => m.id));
  if (candidateSave.missionHistory.some((m) => !cloudMissionIds.has(m.id))) {
    return true;
  }
  if (candidateSave.activeMission && !cloudSave.activeMission) {
    return true;
  }

  // 3. Epic missions
  const cloudEpicIds = new Set(cloudSave.epicMissions.map((e) => e.id));
  if (candidateSave.epicMissions.some((e) => !cloudEpicIds.has(e.id))) {
    return true;
  }

  // 4. Trophies
  const cloudTrophyIds = new Set(
    cloudSave.unlockedTrophies.map((t) => t.trophyId)
  );
  if (
    candidateSave.unlockedTrophies.some((t) => !cloudTrophyIds.has(t.trophyId))
  ) {
    return true;
  }

  // 5. Journey achievements (stamps, relics, milestones) & discoveries
  const cloudAchIds = new Set(
    (cloudSave.journeyAchievements || []).map((a) => a.id)
  );
  if (
    (candidateSave.journeyAchievements || []).some((a) => !cloudAchIds.has(a.id))
  ) {
    return true;
  }

  const cloudDiscIds = new Set(
    (cloudSave.challengeTileDiscoveries || []).map((d) => d.id)
  );
  if (
    (candidateSave.challengeTileDiscoveries || []).some(
      (d) => !cloudDiscIds.has(d.id)
    )
  ) {
    return true;
  }

  // 6. Personal rewards
  const cloudRewardMap = new Map(
    cloudSave.personalRewards.map((r) => [r.id, r])
  );
  for (const lr of candidateSave.personalRewards) {
    const cr = cloudRewardMap.get(lr.id);
    if (!cr) return true;
    if ((lr.unlocked && !cr.unlocked) || (lr.claimed && !cr.claimed)) {
      return true;
    }
  }

  // 7. Bingo cells marked
  const cloudMarkedBingo = new Set(
    cloudSave.bingo.cells.filter((c) => c.marked).map((c) => c.id)
  );
  if (
    candidateSave.bingo.cells.some(
      (c) => c.marked && !cloudMarkedBingo.has(c.id)
    )
  ) {
    return true;
  }

  // 8. Reward ledger & processed operations & board steps
  const cloudOpSet = new Set(cloudSave.processedOperationIds);
  if (candidateSave.processedOperationIds.some((id) => !cloudOpSet.has(id))) {
    return true;
  }
  const cloudLedgerOpSet = new Set(
    cloudSave.rewardLedger.map((r) => r.operationId)
  );
  if (
    candidateSave.rewardLedger.some(
      (r) => !cloudLedgerOpSet.has(r.operationId)
    )
  ) {
    return true;
  }
  if (candidateSave.board.totalSteps > cloudSave.board.totalSteps) {
    return true;
  }

  return false;
}

/**
 * Classifies the relationship between the current cloud save and a candidate
 * local/backup save across all progression dimensions.
 */
export function evaluateCloudImportRelationship(
  cloudSave: GameSaveData | null,
  candidateSave: GameSaveData
): CloudImportRelationship {
  if (!hasSubstantiveProgress(candidateSave)) {
    return 'candidate_empty';
  }
  if (!cloudSave || !hasSubstantiveProgress(cloudSave)) {
    return 'cloud_effectively_empty';
  }
  if (!hasUnmergedSubstantiveProgress(cloudSave, candidateSave)) {
    return 'already_synced';
  }
  return 'conflict';
}

/**
 * Validates that an uploaded JSON string belongs to a legitimate Lendora /
 * Aventura entre Páginas save file, migrates it to schema v5, re-binds identity
 * fields to `targetUid`, and verifies Firestore payload bounds.
 */
export function parseAndValidateImportBackupJson(
  jsonText: string,
  targetUid: string
): ParseImportBackupResult {
  const trimmed = (jsonText || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'O arquivo selecionado está vazio.' };
  }
  if (new TextEncoder().encode(trimmed).length > MAX_IMPORT_JSON_BYTES * 2) {
    return {
      ok: false,
      error:
        'O arquivo excede o tamanho máximo suportado pelo backup do Lendora.',
    };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(trimmed);
  } catch {
    return {
      ok: false,
      error:
        'Não foi possível ler o arquivo JSON. Selecione um backup válido exportado pelo Lendora.',
    };
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      error: 'Formato inválido: o backup precisa ser um objeto JSON do jogo.',
    };
  }

  const parsed = raw as Record<string, unknown>;
  const profile = parsed.profile;
  const board = parsed.board;
  const books = parsed.books;

  if (
    !profile ||
    typeof profile !== 'object' ||
    Array.isArray(profile) ||
    !board ||
    typeof board !== 'object' ||
    Array.isArray(board) ||
    !Array.isArray(books)
  ) {
    return {
      ok: false,
      error:
        'Este arquivo não corresponde ao formato legítimo do Lendora (faltam profile, board ou books).',
    };
  }

  const boardObj = board as Record<string, unknown>;
  const hasNumericBoardMarker =
    typeof boardObj.currentTile === 'number' ||
    typeof boardObj.totalSteps === 'number';
  const hasDomainMarker =
    'bingo' in parsed ||
    'missionHistory' in parsed ||
    'epicMissions' in parsed ||
    'unlockedTrophies' in parsed ||
    'adventureLog' in parsed ||
    'version' in parsed;

  if (!hasNumericBoardMarker || !hasDomainMarker) {
    return {
      ok: false,
      error:
        'Estrutura incompatível com um backup legítimo do Lendora. Verifique se selecionou o arquivo correto.',
    };
  }

  const rawVersion = Number(parsed.version ?? 1);
  if (!Number.isFinite(rawVersion) || rawVersion < 1) {
    return {
      ok: false,
      error: 'Versão de backup inválida.',
    };
  }
  if (rawVersion > CURRENT_SAVE_VERSION) {
    return {
      ok: false,
      error: `Este backup foi gerado em uma versão mais recente (v${rawVersion}) não suportada ainda.`,
    };
  }

  const migrated = migrateSaveData(parsed as Partial<GameSaveData>, targetUid);
  const sanitized = sanitizeGameSaveForCloud(migrated, targetUid);
  const payloadBytes = estimateCloudPayloadBytes(sanitized);

  if (payloadBytes > MAX_IMPORT_JSON_BYTES) {
    return {
      ok: false,
      error:
        'O backup sanitizado excede o limite de tamanho de documento do Firestore (1 MiB).',
    };
  }

  return {
    ok: true,
    sourceVersion: Math.round(rawVersion),
    saveData: sanitized,
    summary: summarizeSaveProgress(sanitized),
    fingerprint: getLocalSaveFingerprint(sanitized),
    payloadBytes,
  };
}

/**
 * Discovers all valid local saves/backups available in the current browser
 * origin that contain substantive progress, deduplicated by fingerprint.
 */
export function listAvailableLocalImportCandidates(
  activeUid: string
): LocalImportCandidate[] {
  const rawSlots = readLocalSaveSlotsForImport(activeUid);
  const seenFingerprints = new Set<string>();
  const candidates: LocalImportCandidate[] = [];

  for (const slot of rawSlots) {
    const parsed = parseAndValidateImportBackupJson(slot.rawJson, activeUid);
    if (!parsed.ok) continue;
    if (!hasSubstantiveProgress(parsed.saveData)) continue;
    if (seenFingerprints.has(parsed.fingerprint)) continue;

    seenFingerprints.add(parsed.fingerprint);
    candidates.push({
      id: slot.slotId,
      sourceKind: 'local_slot',
      label: slot.label,
      description: slot.description,
      sourceVersion: parsed.sourceVersion,
      fingerprint: parsed.fingerprint,
      saveData: parsed.saveData,
      summary: parsed.summary,
    });
  }

  return candidates;
}

/**
 * Produces the canonical v5 save to persist on cloud import:
 * - When the cloud document has NO substantive progress (`!hasSubstantiveProgress(cloud)`),
 *   imports the complete candidate save (preserving its Bingo board, relics, books,
 *   missions, profile/pawn, trophies, and deduplicated rewardLedger/processedOperationIds)
 *   with all identity fields re-bound to `targetUid`.
 * - When BOTH cloud and candidate have substantive progress, performs an idempotent
 *   merge via `mergeLocalAndCloudSaves` without duplicating rewards or operations.
 */
export function prepareSaveForCloudImport(params: {
  cloudSave: GameSaveData | null;
  candidateSave: GameSaveData;
  targetUid: string;
  fallbackDisplayName?: string;
}): {
  saveData: GameSaveData;
  mode: 'full_import_into_empty_cloud' | 'merged_with_cloud';
} {
  const { cloudSave, candidateSave, targetUid, fallbackDisplayName } = params;
  const normalizedCandidate = sanitizeGameSaveForCloud(candidateSave, targetUid);

  if (!cloudSave || !hasSubstantiveProgress(cloudSave)) {
    const dedupOps = Array.from(
      new Set(normalizedCandidate.processedOperationIds)
    ).slice(-5000);
    const seenLedgerOps = new Set<string>();
    const dedupLedger = normalizedCandidate.rewardLedger.filter((entry) => {
      if (!entry?.operationId || seenLedgerOps.has(entry.operationId)) {
        return false;
      }
      seenLedgerOps.add(entry.operationId);
      return true;
    });

    const fullImport: GameSaveData = sanitizeGameSaveForCloud(
      {
        ...normalizedCandidate,
        version: CURRENT_SAVE_VERSION,
        onboarded:
          normalizedCandidate.onboarded ||
          Boolean(cloudSave?.onboarded) ||
          hasSubstantiveProgress(normalizedCandidate),
        profile: {
          ...normalizedCandidate.profile,
          id: targetUid,
          name:
            normalizedCandidate.profile.name.trim() ||
            cloudSave?.profile.name.trim() ||
            fallbackDisplayName?.trim() ||
            'Leitor Aventureiro',
          readerTitle:
            normalizedCandidate.profile.readerTitle.trim() ||
            cloudSave?.profile.readerTitle.trim() ||
            'Viajante de Histórias',
          updatedAt: new Date().toISOString(),
        },
        processedOperationIds: dedupOps,
        rewardLedger: dedupLedger,
      },
      targetUid
    );

    return {
      saveData: fullImport,
      mode: 'full_import_into_empty_cloud',
    };
  }

  const merged = sanitizeGameSaveForCloud(
    mergeLocalAndCloudSaves(cloudSave, normalizedCandidate, targetUid),
    targetUid
  );

  return {
    saveData: merged,
    mode: 'merged_with_cloud',
  };
}
