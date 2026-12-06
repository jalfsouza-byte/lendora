import { FREE_READING_MILESTONES } from '@/src/config/gameConfig';
import {
  evaluateFreeReadingProgress,
  isFreeReadingMission,
} from '@/src/engine/gameEngine';
import type { ActiveMission, Book } from '@/src/types/game';

export type ReadButtonDestination =
  | 'reading_mode'
  | 'timer_paused'
  | 'timer_ready'
  | 'reading_hub';

export type ReadButtonTone = 'idle' | 'running' | 'paused' | 'ready' | 'done';

/**
 * Deterministic router for the central "Ler" button across all 4 timer states.
 * Never resets or duplicates an active session, and never silently discards a ready mission.
 */
export function resolveReadButtonDestination(
  activeMission: ActiveMission | null
): ReadButtonDestination {
  if (!activeMission) return 'reading_hub';
  if (activeMission.status === 'running') return 'reading_mode';
  if (activeMission.status === 'paused') return 'timer_paused';
  return 'timer_ready';
}

/**
 * Returns whether the user can start a brand-new reading session directly from
 * the Central de Leitura without conflicting with an existing mission.
 */
export function canStartNewSessionFromHub(
  activeMission: ActiveMission | null
): boolean {
  return activeMission === null;
}

/**
 * Pre-selects a sensible optional default book for a new reading session:
 * 1) Active mission's linked book (if still present in library)
 * 2) Most recently updated book with status === 'reading'
 * 3) Empty string (Leitura avulsa / sem livro vinculado) — never mandatory.
 */
export function pickDefaultBookIdForSession(
  books: Book[],
  activeMission?: ActiveMission | null
): string {
  if (activeMission?.bookId) {
    const linked = books.find((b) => b.id === activeMission.bookId);
    if (linked) return linked.id;
  }

  const currentlyReading = books.filter((b) => b.status === 'reading');
  if (currentlyReading.length === 0) return '';

  const sorted = [...currentlyReading].sort((a, b) => {
    const timeA = Date.parse(a.updatedAt || a.createdAt || '') || 0;
    const timeB = Date.parse(b.updatedAt || b.createdAt || '') || 0;
    return timeB - timeA;
  });

  return sorted[0]?.id ?? '';
}

/**
 * Returns books eligible to be linked to a reading session (reading, want_to_read, paused),
 * excluding completed books and prioritizing currently reading books first, sorted by most
 * recently updated within each group.
 */
export function getSelectableBooksForSession(books: Book[]): Book[] {
  const rank: Record<string, number> = {
    reading: 0,
    want_to_read: 1,
    paused: 2,
  };

  return books
    .filter(
      (b) =>
        b.status === 'reading' ||
        b.status === 'want_to_read' ||
        b.status === 'paused'
    )
    .sort((a, b) => {
      const rankDiff = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      if (rankDiff !== 0) return rankDiff;
      const timeA = Date.parse(a.updatedAt || a.createdAt || '') || 0;
      const timeB = Date.parse(b.updatedAt || b.createdAt || '') || 0;
      return timeB - timeA;
    });
}

/**
 * Accessible labels & visual tone for the central "Ler" CTA across all session states.
 */
export function getReadButtonMeta(
  activeMission: ActiveMission | null,
  formattedTimer: string | null,
  isMissionTimerFinished = false
): {
  shortLabel: string;
  desktopTitle: string;
  desktopSubtitle: string;
  ariaLabel: string;
  tone: ReadButtonTone;
} {
  if (!activeMission) {
    return {
      shortLabel: 'Ler',
      desktopTitle: 'Ler',
      desktopSubtitle: 'Leitura Livre ou Roleta',
      ariaLabel: 'Ler — abrir Central de Leitura e cronômetro',
      tone: 'idle',
    };
  }

  const isFree = isFreeReadingMission(activeMission);
  const timerPart = formattedTimer ? ` (${formattedTimer})` : '';

  if (activeMission.status === 'running') {
    if (!isFree && isMissionTimerFinished) {
      return {
        shortLabel: 'Ler',
        desktopTitle: 'Concluir Leitura',
        desktopSubtitle: `Tempo completo${timerPart}`,
        ariaLabel: `Sessão concluída${timerPart} — abrir Modo Leitura para registrar`,
        tone: 'done',
      };
    }
    return {
      shortLabel: 'Ler',
      desktopTitle: isFree ? 'Lendo agora' : 'Sessão ativa',
      desktopSubtitle: formattedTimer
        ? `Cronômetro em ${formattedTimer}`
        : 'Modo Leitura Focada',
      ariaLabel: `Sessão de leitura em andamento${timerPart} — voltar ao Modo Leitura Focada`,
      tone: 'running',
    };
  }

  if (activeMission.status === 'paused') {
    return {
      shortLabel: 'Ler',
      desktopTitle: 'Sessão Pausada',
      desktopSubtitle: formattedTimer
        ? `Retomar em ${formattedTimer}`
        : 'Retomar ou finalizar',
      ariaLabel: `Sessão pausada${timerPart} — abrir para retomar ou finalizar`,
      tone: 'paused',
    };
  }

  // status === 'ready' (drawn from Roulette)
  return {
    shortLabel: 'Ler',
    desktopTitle: 'Sessão Pronta',
    desktopSubtitle: `${activeMission.durationMinutes} min · iniciar ou ajustar`,
    ariaLabel: `Missão da Roleta pronta (${activeMission.title}) — abrir Central de Leitura`,
    tone: 'ready',
  };
}

function formatRemainingDuration(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Computes a calm, single-line next-milestone indicator for Focused Reading Mode
 * (reusing evaluateFreeReadingProgress so reward logic has one single source of truth).
 */
export function formatNextMilestoneHint(params: {
  elapsedMs: number;
  demoSpeedTimer: boolean;
  isRewardedDaily: boolean;
}): {
  achievedSteps: number;
  primaryText: string;
  secondaryText: string | null;
  progressRatio: number;
} {
  const { elapsedMs, demoSpeedTimer, isRewardedDaily } = params;
  const progress = evaluateFreeReadingProgress(elapsedMs, demoSpeedTimer);
  const unitMs = demoSpeedTimer ? 1_000 : 60_000;
  const unitLabel = demoSpeedTimer ? 'seg' : 'min';

  const achievedSteps =
    demoSpeedTimer || isRewardedDaily ? progress.rewardSteps : 0;

  if (!demoSpeedTimer && !isRewardedDaily) {
    return {
      achievedSteps: 0,
      primaryText: 'Tempo sendo registrado normalmente',
      secondaryText: 'Cota diária de bônus já utilizada hoje (+0 casas)',
      progressRatio: Math.min(
        1,
        elapsedMs /
          (FREE_READING_MILESTONES[FREE_READING_MILESTONES.length - 1].minutes *
            unitMs)
      ),
    };
  }

  if (progress.cappedAtMax) {
    return {
      achievedSteps,
      primaryText: `Marco máximo alcançado (+${achievedSteps} casas)`,
      secondaryText: 'Seu tempo extra continua sendo registrado no histórico',
      progressRatio: 1,
    };
  }

  const nextMilestone = progress.nextMilestone;
  const nextMin = nextMilestone?.minutes ?? 10;
  const nextSteps = nextMilestone?.rewardSteps ?? 1;
  const remainingMs = nextMilestone?.remainingMs ?? Math.max(0, nextMin * unitMs - elapsedMs);
  const progressRatio = nextMilestone
    ? Math.min(1, Math.max(0, nextMilestone.progressPct / 100))
    : 1;

  if (achievedSteps === 0) {
    return {
      achievedSteps: 0,
      primaryText: `Próximo marco: ${nextMin} ${unitLabel} (+${nextSteps} ${
        nextSteps === 1 ? 'casa' : 'casas'
      })`,
      secondaryText: `Faltam ${formatRemainingDuration(remainingMs)}`,
      progressRatio,
    };
  }

  return {
    achievedSteps,
    primaryText: `Marco atual: +${achievedSteps} ${
      achievedSteps === 1 ? 'casa' : 'casas'
    } · próximo em ${nextMin} ${unitLabel} (+${nextSteps})`,
    secondaryText: `Faltam ${formatRemainingDuration(remainingMs)}`,
    progressRatio,
  };
}
