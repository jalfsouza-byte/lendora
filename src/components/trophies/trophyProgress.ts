import { EXPEDITION_BOARD_LENGTH, TROPHY_CATALOG } from '@/src/config/gameConfig';
import type { GameSaveData, TrophyDefinition } from '@/src/types/game';

export type TrophyEmblemFrame =
  | 'compass_rose'
  | 'wax_seal'
  | 'shield'
  | 'bookplate'
  | 'medallion';

export interface TrophyVisualTheme {
  categoryLabel: string;
  accentHex: string;
  accentSoftBg: string;
  headerBg: string;
  headerFg: string;
  frame: TrophyEmblemFrame;
}

export interface TrophyProgressInfo {
  trophyId: string;
  unlocked: boolean;
  unlockedAt: string | null;
  current: number;
  target: number;
  ratio: number;
  /** Short tabular counter, e.g. "1 / 3 categorias" */
  counterLabel: string;
  /** Clear human-readable "quanto falta" text, e.g. "Faltam 2 categorias na roleta" */
  remainingLabel: string;
}

const TROPHY_THEMES: Record<string, TrophyVisualTheme> = {
  first_steps: {
    categoryLabel: 'Jornada',
    accentHex: '#157A4B',
    accentSoftBg: '#E6F4EC',
    headerBg: '#145338',
    headerFg: '#FAF5E8',
    frame: 'compass_rose',
  },
  first_mission: {
    categoryLabel: 'Jornada',
    accentHex: '#D9910F',
    accentSoftBg: '#FDF3D7',
    headerBg: '#F5CE52',
    headerFg: '#231B15',
    frame: 'wax_seal',
  },
  daily_duo: {
    categoryLabel: 'Hábito',
    accentHex: '#D63B27',
    accentSoftBg: '#FCE9E5',
    headerBg: '#D63B27',
    headerFg: '#FAF5E8',
    frame: 'shield',
  },
  three_categories: {
    categoryLabel: 'Leitura',
    accentHex: '#D9910F',
    accentSoftBg: '#FDF3D7',
    headerBg: '#F5CE52',
    headerFg: '#231B15',
    frame: 'medallion',
  },
  first_book: {
    categoryLabel: 'Estante',
    accentHex: '#D63B27',
    accentSoftBg: '#FCE9E5',
    headerBg: '#D63B27',
    headerFg: '#FAF5E8',
    frame: 'bookplate',
  },
  epic_hero: {
    categoryLabel: 'Épica',
    accentHex: '#1C56D9',
    accentSoftBg: '#E8EFFD',
    headerBg: '#1C56D9',
    headerFg: '#FAF5E8',
    frame: 'shield',
  },
  bingo_line: {
    categoryLabel: 'Bingo',
    accentHex: '#1C56D9',
    accentSoftBg: '#E8EFFD',
    headerBg: '#1C56D9',
    headerFg: '#FAF5E8',
    frame: 'bookplate',
  },
  bingo_master: {
    categoryLabel: 'Bingo',
    accentHex: '#D9910F',
    accentSoftBg: '#FDF3D7',
    headerBg: '#F5CE52',
    headerFg: '#231B15',
    frame: 'medallion',
  },
  lap_champion: {
    categoryLabel: 'Expedição',
    accentHex: '#145338',
    accentSoftBg: '#E6F4EC',
    headerBg: '#145338',
    headerFg: '#FAF5E8',
    frame: 'wax_seal',
  },
  relic_golden_bookmark: {
    categoryLabel: 'Relíquia · Casa 30',
    accentHex: '#D9910F',
    accentSoftBg: '#FDF3D7',
    headerBg: '#F5CE52',
    headerFg: '#231B15',
    frame: 'wax_seal',
  },
  relic_brass_spyglass: {
    categoryLabel: 'Relíquia · Casa 90',
    accentHex: '#157A4B',
    accentSoftBg: '#E6F4EC',
    headerBg: '#145338',
    headerFg: '#FAF5E8',
    frame: 'compass_rose',
  },
  relic_dome_key: {
    categoryLabel: 'Relíquia · Casa 150',
    accentHex: '#D63B27',
    accentSoftBg: '#FCE9E5',
    headerBg: '#D63B27',
    headerFg: '#FAF5E8',
    frame: 'shield',
  },
};

const DEFAULT_THEME_BY_CATEGORY: Record<TrophyDefinition['category'], TrophyVisualTheme> = {
  journey: {
    categoryLabel: 'Jornada',
    accentHex: '#157A4B',
    accentSoftBg: '#E6F4EC',
    headerBg: '#145338',
    headerFg: '#FAF5E8',
    frame: 'compass_rose',
  },
  reading: {
    categoryLabel: 'Leitura',
    accentHex: '#D63B27',
    accentSoftBg: '#FCE9E5',
    headerBg: '#D63B27',
    headerFg: '#FAF5E8',
    frame: 'bookplate',
  },
  bingo: {
    categoryLabel: 'Bingo',
    accentHex: '#1C56D9',
    accentSoftBg: '#E8EFFD',
    headerBg: '#1C56D9',
    headerFg: '#FAF5E8',
    frame: 'shield',
  },
  relic: {
    categoryLabel: 'Relíquia',
    accentHex: '#D9910F',
    accentSoftBg: '#FDF3D7',
    headerBg: '#F5CE52',
    headerFg: '#231B15',
    frame: 'wax_seal',
  },
};

export function getTrophyVisualTheme(trophy: TrophyDefinition): TrophyVisualTheme {
  return TROPHY_THEMES[trophy.id] ?? DEFAULT_THEME_BY_CATEGORY[trophy.category];
}

function getLocalTodayKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function plural(n: number, singular: string, pluralWord: string): string {
  return `${n} ${n === 1 ? singular : pluralWord}`;
}

/**
 * Computes deterministic, read-only "quanto falta" progress for a single trophy
 * matching evaluateTrophies() and board relic tile thresholds in gameEngine.ts.
 */
export function computeTrophyProgress(
  trophy: TrophyDefinition,
  saveData: GameSaveData,
  todayKey: string = getLocalTodayKey()
): TrophyProgressInfo {
  const unlock = saveData.unlockedTrophies.find((u) => u.trophyId === trophy.id);
  const unlocked = Boolean(unlock);
  const unlockedAt = unlock?.unlockedAt ?? null;

  const validRealMissions = saveData.missionHistory.filter(
    (m) =>
      m.status === 'completed' &&
      !m.isDemoMode &&
      !m.endedEarlyWithoutReward
  );

  const build = (
    rawCurrent: number,
    target: number,
    counterUnitSingular: string,
    counterUnitPlural: string,
    remainingBuilder: (missing: number) => string
  ): TrophyProgressInfo => {
    const safeTarget = Math.max(1, target);
    const clamped = unlocked
      ? safeTarget
      : Math.max(0, Math.min(safeTarget, Math.floor(rawCurrent)));
    const missing = Math.max(0, safeTarget - clamped);
    return {
      trophyId: trophy.id,
      unlocked,
      unlockedAt,
      current: clamped,
      target: safeTarget,
      ratio: Math.min(1, clamped / safeTarget),
      counterLabel: `${clamped} / ${safeTarget} ${safeTarget === 1 ? counterUnitSingular : counterUnitPlural}`,
      remainingLabel: unlocked
        ? 'Conquistada'
        : missing === 0
        ? 'Pronta para desbloquear'
        : remainingBuilder(missing),
    };
  };

  switch (trophy.id) {
    case 'first_steps':
      return build(
        saveData.board.totalSteps > 0 ? 1 : 0,
        1,
        'passo',
        'passos',
        () => 'Falta avançar 1 casa na trilha'
      );

    case 'first_mission':
      return build(
        validRealMissions.length,
        1,
        'sessão',
        'sessões',
        () => 'Falta concluir 1 sessão real'
      );

    case 'daily_duo': {
      const completedRewardedToday = validRealMissions.filter(
        (m) => m.isRewardedDaily && m.completedAt?.startsWith(todayKey)
      ).length;
      const dailyCount =
        saveData.dailyProgress.dateKey === todayKey
          ? Math.max(
              completedRewardedToday,
              saveData.dailyProgress.rewardedQuickMissionsCount
            )
          : completedRewardedToday;
      return build(
        dailyCount,
        2,
        'missão hoje',
        'missões hoje',
        (missing) =>
          missing === 1
            ? 'Falta 1 missão recompensada hoje'
            : `Faltam ${missing} missões recompensadas hoje`
      );
    }

    case 'three_categories': {
      const completedCats = new Set(validRealMissions.map((m) => m.category));
      const count = (['free_reading', 'focus_challenge', 'literary_exploration'] as const).filter(
        (cat) => completedCats.has(cat)
      ).length;
      return build(
        count,
        3,
        'categoria',
        'categorias',
        (missing) =>
          missing === 1
            ? 'Falta 1 categoria da roleta'
            : `Faltam ${missing} categorias da roleta`
      );
    }

    case 'first_book': {
      const completedBooks = saveData.books.filter(
        (b) => b.status === 'completed' && !b.historicalArchive
      ).length;
      return build(
        completedBooks,
        1,
        'livro',
        'livros',
        () => 'Falta concluir 1 livro na estante'
      );
    }

    case 'epic_hero': {
      const completedEpics = saveData.epicMissions.filter(
        (e) => e.status === 'completed'
      ).length;
      return build(
        completedEpics,
        1,
        'épica',
        'épicas',
        () => 'Falta concluir 1 Missão Épica'
      );
    }

    case 'bingo_line': {
      const lines = saveData.bingo.completedLineIds.length;
      return build(
        lines,
        1,
        'linha',
        'linhas',
        () => 'Falta completar 1 linha no Bingo'
      );
    }

    case 'bingo_master': {
      const markedCells = saveData.bingo.cells.filter((c) => c.marked).length;
      const totalCells = Math.max(1, saveData.bingo.cells.length || 16);
      return build(
        markedCells,
        totalCells,
        'casa',
        'casas',
        (missing) =>
          `Faltam ${plural(missing, 'casa', 'casas')} na cartela do Bingo`
      );
    }

    case 'lap_champion': {
      const currentTileProgress =
        saveData.board.lapsCompleted >= 1
          ? EXPEDITION_BOARD_LENGTH
          : saveData.board.currentTile;
      return build(
        currentTileProgress,
        EXPEDITION_BOARD_LENGTH,
        'casa',
        'casas',
        (missing) =>
          `Faltam ${plural(missing, 'casa', 'casas')} para completar a volta`
      );
    }

    case 'relic_golden_bookmark': {
      const progress =
        saveData.board.lapsCompleted >= 1 ? 30 : saveData.board.currentTile;
      return build(
        progress,
        30,
        'casa',
        'casas',
        (missing) => `Faltam ${plural(missing, 'casa', 'casas')} até a casa 30`
      );
    }

    case 'relic_brass_spyglass': {
      const progress =
        saveData.board.lapsCompleted >= 1 ? 90 : saveData.board.currentTile;
      return build(
        progress,
        90,
        'casa',
        'casas',
        (missing) => `Faltam ${plural(missing, 'casa', 'casas')} até a casa 90`
      );
    }

    case 'relic_dome_key': {
      const progress =
        saveData.board.lapsCompleted >= 1 ? 150 : saveData.board.currentTile;
      return build(
        progress,
        150,
        'casa',
        'casas',
        (missing) => `Faltam ${plural(missing, 'casa', 'casas')} até a casa 150`
      );
    }

    default:
      return build(unlocked ? 1 : 0, 1, 'meta', 'metas', () => 'Continue sua jornada');
  }
}

export function computeAllTrophiesProgress(
  saveData: GameSaveData,
  todayKey?: string
): Map<string, TrophyProgressInfo> {
  const map = new Map<string, TrophyProgressInfo>();
  for (const trophy of TROPHY_CATALOG) {
    map.set(trophy.id, computeTrophyProgress(trophy, saveData, todayKey));
  }
  return map;
}
