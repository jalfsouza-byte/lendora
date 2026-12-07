import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Flame,
  Info,
  Play,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import {
  DAILY_STREAK_GOAL_MINUTES,
  buildMonthCalendarGrid,
  type CalendarDayCell,
  type ReadingStreakSummary,
} from '@/src/engine/readingStreak';

const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const CONSTANCY_MILESTONES = [3, 7, 14, 30] as const;

function formatDayCount(days: number): string {
  return days === 1 ? '1 dia' : `${days} dias`;
}

function formatReadableDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const months = [
    'jan',
    'fev',
    'mar',
    'abr',
    'mai',
    'jun',
    'jul',
    'ago',
    'set',
    'out',
    'nov',
    'dez',
  ];
  return `${d} de ${months[m - 1] ?? m} de ${y}`;
}

/**
 * Illustrated brass lantern with magical reading flame matching Lendora's
 * storybook parchment-and-ink aesthetic. Uses crisp static vector art with
 * zero distracting pulsing animations.
 */
export const LanternFlameIcon: React.FC<{
  state: 'lit' | 'waiting' | 'unlit';
  className?: string;
}> = ({ state, className = 'w-10 h-10' }) => {
  const isLit = state === 'lit';
  const isWaiting = state === 'waiting';

  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Subtle warm halo when lit */}
      {isLit && <circle cx="24" cy="26" r="18" fill="#f8d35c" fillOpacity="0.28" />}
      {isWaiting && (
        <circle cx="24" cy="26" r="16" fill="#e5a00d" fillOpacity="0.16" />
      )}

      {/* Top ring & cap */}
      <circle
        cx="24"
        cy="7"
        r="3"
        stroke="#231915"
        strokeWidth="2.2"
        fill="#ebdcb9"
      />
      <path
        d="M15 14C15 11.5 19 10 24 10C29 10 33 11.5 33 14H15Z"
        fill="#c58b2a"
        stroke="#231915"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />

      {/* Lantern glass body */}
      <rect
        x="14"
        y="14"
        width="20"
        height="22"
        rx="4"
        fill={isLit ? '#fff7d6' : isWaiting ? '#fdf4d7' : '#ece4d0'}
        stroke="#231915"
        strokeWidth="2.2"
      />

      {/* Side brass bars */}
      <line
        x1="17.5"
        y1="14"
        x2="17.5"
        y2="36"
        stroke="#231915"
        strokeWidth="1.4"
        strokeOpacity="0.35"
      />
      <line
        x1="30.5"
        y1="14"
        x2="30.5"
        y2="36"
        stroke="#231915"
        strokeWidth="1.4"
        strokeOpacity="0.35"
      />

      {/* Flame inside lantern */}
      {isLit ? (
        <>
          <path
            d="M24 17.5C24 17.5 29.2 22.4 29.2 26.8C29.2 29.9 26.9 32.2 24 32.2C21.1 32.2 18.8 29.9 18.8 26.8C18.8 22.4 24 17.5 24 17.5Z"
            fill="#e86a17"
            stroke="#231915"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M24 22.3C24 22.3 26.8 25 26.8 27.6C26.8 29.3 25.6 30.6 24 30.6C22.4 30.6 21.2 29.3 21.2 27.6C21.2 25 24 22.3 24 22.3Z"
            fill="#fde047"
          />
        </>
      ) : isWaiting ? (
        <path
          d="M24 21.5C24 21.5 27.4 24.8 27.4 27.7C27.4 29.8 25.9 31.4 24 31.4C22.1 31.4 20.6 29.8 20.6 27.7C20.6 24.8 24 21.5 24 21.5Z"
          fill="#f59e0b"
          stroke="#231915"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M24 24.5C24 24.5 26.2 26.7 26.2 28.6C26.2 30 25.2 31 24 31C22.8 31 21.8 30 21.8 28.6C21.8 26.7 24 24.5 24 24.5Z"
          fill="#b8ad98"
          stroke="#231915"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      )}

      {/* Lantern base */}
      <rect
        x="12"
        y="36"
        width="24"
        height="4.5"
        rx="2"
        fill="#9a6721"
        stroke="#231915"
        strokeWidth="2.2"
      />
      <rect
        x="15.5"
        y="40.5"
        width="17"
        height="2.5"
        rx="1.2"
        fill="#231915"
      />
    </svg>
  );
};

/**
 * Compact Daily Reading Streak Card displayed in Central de Leitura (TimerView).
 * Communicates current streak, daily 10-minute progress, remaining time, or
 * completed daily status with zero visual clutter.
 */
export const ReadingStreakBanner: React.FC<{
  streak: ReadingStreakSummary;
  demoSpeedTimer?: boolean;
}> = ({ streak, demoSpeedTimer = false }) => {
  const lanternState: 'lit' | 'waiting' | 'unlit' = streak.todayGoalMet
    ? 'lit'
    : streak.streakState === 'at_risk_today' ||
      streak.streakState === 'in_progress_new'
    ? 'waiting'
    : 'unlit';

  const progressPct = Math.round(streak.todayProgressRatio * 100);
  const clampedTodayMins = Math.min(
    DAILY_STREAK_GOAL_MINUTES,
    streak.todayEffectiveMinutes
  );

  return (
    <section
      aria-label="Ofensiva de leitura diária"
      className={`rounded-2xl px-3.5 py-3 border-2 border-[#231B15] shadow-[0_2px_0_#231B15] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09] ${
        streak.todayGoalMet ? 'bg-[#EAF5EE] dark:bg-[#163326]' : 'bg-[#F2EBD9] dark:bg-[#212A25]'
      }`}
    >
      <div className="flex items-center gap-3">
        <div
          className={`w-10 h-10 rounded-xl border-2 border-[#231B15] flex items-center justify-center shrink-0 dark:border-[#64766B] ${
            streak.todayGoalMet
              ? 'bg-[#F5CE52]/40'
              : lanternState === 'waiting'
              ? 'bg-[#FAF5E8] dark:bg-[#1B221E]'
              : 'bg-[#E6DEC8]'
          }`}
        >
          <LanternFlameIcon state={lanternState} className="w-8 h-8" />
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          {/* Top line: Streak + Record + Daily Min Counter */}
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="font-display text-base sm:text-lg font-bold text-[#231B15] tabular-nums leading-none dark:text-[#F5EFE1]">
                {formatDayCount(streak.currentStreak)}
              </span>
              <span className="text-xs font-bold text-[#3F3229] truncate dark:text-[#C9C0AE]">
                de ofensiva
                {streak.longestStreak > 0
                  ? ` · Recorde: ${streak.longestStreak}`
                  : ''}
              </span>
            </div>

            <span
              className={`font-mono text-xs font-bold tabular-nums shrink-0 ${
                streak.todayGoalMet ? 'text-[#145338] dark:text-[#62D39A]' : 'text-[#231B15] dark:text-[#F5EFE1]'
              }`}
            >
              {streak.todayEffectiveMinutes}/{DAILY_STREAK_GOAL_MINUTES} min
            </span>
          </div>

          {/* Slim Daily Goal Progress Bar */}
          <div
            className="w-full h-2 rounded-full bg-[#DED3B7] border border-[#231B15]/30 overflow-hidden dark:border-[#8FA396]/35"
            role="progressbar"
            aria-label="Progresso da meta diária de 10 minutos"
            aria-valuenow={clampedTodayMins}
            aria-valuemin={0}
            aria-valuemax={DAILY_STREAK_GOAL_MINUTES}
          >
            <div
              className={`h-full transition-all duration-300 ${
                streak.todayGoalMet ? 'bg-[#145338]' : 'bg-[#D9910F]'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Concise Status Line */}
          <p
            className={`text-xs leading-snug ${
              streak.todayGoalMet
                ? 'font-bold text-[#145338] dark:text-[#62D39A]'
                : 'font-semibold text-[#3F3229] dark:text-[#C9C0AE]'
            }`}
          >
            {streak.todayGoalMet
              ? 'Ofensiva mantida hoje! Leitura diária concluída.'
              : streak.streakState === 'at_risk_today'
              ? `Faltam ${streak.todayRemainingMinutes} min hoje para manter sua ofensiva.`
              : `Faltam ${streak.todayRemainingMinutes} min hoje para acender sua ofensiva.`}
            {demoSpeedTimer && (
              <span className="text-[#145338] font-bold dark:text-[#62D39A]">
                {' '}
                · Modo Demo não conta na ofensiva.
              </span>
            )}
          </p>
        </div>
      </div>
    </section>
  );
};

/**
 * Discrete Post-Session Streak Update shown inside MissionCompleteModal
 * after a reading session finishes (never shown during active reading).
 */
export const MissionStreakUpdateBanner: React.FC<{
  streak: ReadingStreakSummary;
  isDemoMode: boolean;
}> = ({ streak, isDemoMode }) => {
  if (isDemoMode) {
    return (
      <div className="p-3 rounded-xl border border-[#231915]/25 bg-[#f9f1de] flex items-center gap-3 text-xs text-[#554238] dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#C9C0AE]">
        <LanternFlameIcon state="unlit" className="w-8 h-8 shrink-0" />
        <p className="leading-relaxed">
          <strong className="text-[#231915] dark:text-[#F5EFE1]">Ofensiva preservada:</strong>{' '}
          sessões do Modo Demonstração não contabilizam minutos na ofensiva diária.
        </p>
      </div>
    );
  }

  const lanternState: 'lit' | 'waiting' | 'unlit' = streak.todayGoalMet
    ? 'lit'
    : 'waiting';

  return (
    <div
      className={`p-3.5 rounded-xl border-2 border-[#231915] flex items-center gap-3 dark:border-[#64766B] ${
        streak.todayGoalMet ? 'bg-[#eef8f1]' : 'bg-[#fdf9ef] dark:bg-[#1E2621]'
      }`}
    >
      <LanternFlameIcon state={lanternState} className="w-9 h-9 shrink-0" />
      <div className="min-w-0 flex-1 space-y-0.5 text-xs">
        {streak.todayGoalMet ? (
          <>
            <p className="font-bold text-[#187a4e] dark:text-[#62D39A]">
              Ofensiva mantida! Você concluiu sua leitura de hoje.
            </p>
            <p className="text-[#554238] tabular-nums dark:text-[#C9C0AE]">
              Ofensiva atual:{' '}
              <strong className="text-[#231915] dark:text-[#F5EFE1]">
                {formatDayCount(streak.currentStreak)}
              </strong>{' '}
              · {streak.todayEffectiveMinutes} min efetivos hoje
            </p>
          </>
        ) : (
          <>
            <p className="font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
              Você leu {streak.todayEffectiveMinutes} de {DAILY_STREAK_GOAL_MINUTES}{' '}
              minutos hoje.
            </p>
            <p className="text-[#554238] tabular-nums dark:text-[#C9C0AE]">
              Faltam{' '}
              <strong className="text-[#231915] dark:text-[#F5EFE1]">
                {streak.todayRemainingMinutes} min
              </strong>{' '}
              para concluir sua meta diária — você pode somar outra sessão hoje.
            </p>
          </>
        )}
      </div>
    </div>
  );
};

/**
/**
 * Reading Statistics & Monthly Calendar section (displayed inside ClubView).
 * Displays current streak, historical record, total completed days,
 * light constancy milestones (3, 7, 14, 30 days), interactive monthly calendar,
 * and clear 10-minute rule explanation while keeping personal history private by default.
 */
export const ReadingStatisticsSection: React.FC<{
  streak: ReadingStreakSummary;
  embedded?: boolean;
  onNavigateToRead?: () => void;
}> = ({ streak, embedded = false, onNavigateToRead }) => {
  const [todayYear, todayMonth1] = streak.todayKey.split('-').map(Number);
  const currentYear = todayYear || new Date().getFullYear();
  const currentMonth0 = (todayMonth1 ? todayMonth1 - 1 : new Date().getMonth());

  const [viewYear, setViewYear] = useState(currentYear);
  const [viewMonth0, setViewMonth0] = useState(currentMonth0);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(streak.todayKey);
  const [streakRulesExpanded, setStreakRulesExpanded] = useState(false);

  // Keep selectedDateKey synced when todayKey changes cleanly
  useEffect(() => {
    setSelectedDateKey((prev) => prev || streak.todayKey);
  }, [streak.todayKey]);

  const earliestBounds = useMemo(() => {
    if (!streak.earliestDateKey) {
      return { year: currentYear, month0: currentMonth0 };
    }
    const [ey, em] = streak.earliestDateKey.split('-').map(Number);
    if (!ey || !em) {
      return { year: currentYear, month0: currentMonth0 };
    }
    // Never bound later than current month
    const earliestIdx = ey * 12 + (em - 1);
    const currentIdx = currentYear * 12 + currentMonth0;
    if (earliestIdx > currentIdx) {
      return { year: currentYear, month0: currentMonth0 };
    }
    return { year: ey, month0: em - 1 };
  }, [streak.earliestDateKey, currentYear, currentMonth0]);

  const canGoPrev =
    viewYear * 12 + viewMonth0 >
    earliestBounds.year * 12 + earliestBounds.month0;
  const canGoNext =
    viewYear * 12 + viewMonth0 < currentYear * 12 + currentMonth0;

  const handlePrevMonth = () => {
    if (!canGoPrev) return;
    if (viewMonth0 === 0) {
      setViewYear((y) => y - 1);
      setViewMonth0(11);
    } else {
      setViewMonth0((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (!canGoNext) return;
    if (viewMonth0 === 11) {
      setViewYear((y) => y + 1);
      setViewMonth0(0);
    } else {
      setViewMonth0((m) => m + 1);
    }
  };

  const monthGrid = useMemo(
    () =>
      buildMonthCalendarGrid({
        year: viewYear,
        monthIndex0: viewMonth0,
        daysByKey: streak.daysByKey,
        todayKey: streak.todayKey,
      }),
    [viewYear, viewMonth0, streak.daysByKey, streak.todayKey]
  );

  const selectedDayRecord = selectedDateKey
    ? streak.daysByKey[selectedDateKey]
    : undefined;

  const lanternState: 'lit' | 'waiting' | 'unlit' = streak.todayGoalMet
    ? 'lit'
    : streak.streakState === 'at_risk_today' ||
      streak.streakState === 'in_progress_new'
    ? 'waiting'
    : 'unlit';

  const progressPct = Math.round(streak.todayProgressRatio * 100);
  const nextMilestone = CONSTANCY_MILESTONES.find(
    (days) => streak.currentStreak < days
  );

  const encouragementText = streak.todayGoalMet
    ? streak.currentStreak >= 7
      ? `Ritmo impecável! ${streak.currentStreak} dias seguidos mantendo a chama acesa.`
      : 'Chama acesa hoje! Sua constância está criando um hábito leve e duradouro.'
    : streak.streakState === 'at_risk_today'
    ? `Faltam só ${streak.todayRemainingMinutes} min hoje para manter sua sequência de ${formatDayCount(streak.currentStreak)} viva.`
    : streak.longestStreak > 0
    ? `Que bom ter você de volta! Bastam ${streak.todayRemainingMinutes} min hoje para reacender sua ofensiva.`
    : `Comece com leveza: ${DAILY_STREAK_GOAL_MINUTES} minutos hoje já acendem seu primeiro dia de ofensiva.`;

  return (
    <section
      aria-label="Ofensivas e Estatísticas de Leitura"
      className={
        embedded
          ? 'p-4 sm:p-5 space-y-4 bg-[#FAF5E8] dark:bg-[#1B221E]'
          : 'collectible-card rounded-2xl p-5 sm:p-6 parchment-surface space-y-5'
      }
    >
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b-2 border-[#231B15]/15 dark:border-[#8FA396]/25">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl border-2 border-[#231B15] bg-[#F5CE52]/35 flex items-center justify-center shrink-0 shadow-[0_2px_0_#231B15] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]">
            <LanternFlameIcon state={lanternState} className="w-9 h-9" />
          </div>
          <div>
            <p className="text-xs font-bold text-[#145338] dark:text-[#62D39A]">
              Ritmo Pessoal &amp; Constância Diária
            </p>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#231B15] leading-tight dark:text-[#F5EFE1]">
              Ofensivas e Estatísticas de Leitura
            </h2>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3F3229] bg-[#F2EBD9] px-3 py-1.5 rounded-xl border border-[#231B15]/20 self-start sm:self-auto dark:text-[#C9C0AE] dark:bg-[#212A25] dark:border-[#8FA396]/25">
          <ShieldCheck className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]" />
          <span>Calendário privado por padrão</span>
        </span>
      </div>

      {/* Minimalist Compact KPI Strip (3 side-by-side cards across mobile & desktop) */}
      <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
        <div
          className={`px-2.5 py-2 sm:px-3.5 sm:py-2.5 rounded-xl border space-y-0.5 min-w-0 ${
            streak.todayGoalMet
              ? 'border-[#145338]/45 bg-[#EAF5EE] dark:border-[#62D39A]/45 dark:bg-[#163326]'
              : 'border-[#231B15]/20 bg-[#FAF5E8] dark:border-[#8FA396]/25 dark:bg-[#1B221E]'
          }`}
        >
          <div className="flex items-center gap-1 text-[10.5px] sm:text-xs font-bold text-[#5C4C40] dark:text-[#C9C0AE]">
            <Flame className="w-3 h-3 text-[#D63B27] shrink-0 dark:text-[#FF8A7A]" />
            <span className="truncate">Ofensiva atual</span>
          </div>
          <p className="font-display text-lg sm:text-2xl font-bold text-[#231B15] tabular-nums leading-tight truncate dark:text-[#F5EFE1]">
            {formatDayCount(streak.currentStreak)}
          </p>
          <p className="text-[10px] sm:text-[11px] font-semibold text-[#145338] truncate dark:text-[#62D39A]">
            {streak.todayGoalMet
              ? 'Hoje ✓'
              : streak.streakState === 'at_risk_today'
              ? `Faltam ${streak.todayRemainingMinutes} min`
              : `${DAILY_STREAK_GOAL_MINUTES} min hoje`}
          </p>
        </div>

        <div className="px-2.5 py-2 sm:px-3.5 sm:py-2.5 rounded-xl border border-[#231B15]/20 bg-[#FAF5E8] space-y-0.5 min-w-0 dark:border-[#8FA396]/25 dark:bg-[#1B221E]">
          <div className="flex items-center gap-1 text-[10.5px] sm:text-xs font-bold text-[#5C4C40] dark:text-[#C9C0AE]">
            <Trophy className="w-3 h-3 text-[#D9910F] shrink-0" />
            <span className="truncate">Maior ofensiva</span>
          </div>
          <p className="font-display text-lg sm:text-2xl font-bold text-[#231B15] tabular-nums leading-tight truncate dark:text-[#F5EFE1]">
            {formatDayCount(streak.longestStreak)}
          </p>
          <p className="text-[10px] sm:text-[11px] font-semibold text-[#5C4C40] truncate dark:text-[#C9C0AE]">
            Recorde
          </p>
        </div>

        <div className="px-2.5 py-2 sm:px-3.5 sm:py-2.5 rounded-xl border border-[#231B15]/20 bg-[#FAF5E8] space-y-0.5 min-w-0 dark:border-[#8FA396]/25 dark:bg-[#1B221E]">
          <div className="flex items-center gap-1 text-[10.5px] sm:text-xs font-bold text-[#5C4C40] dark:text-[#C9C0AE]">
            <CalendarDays className="w-3 h-3 text-[#145338] shrink-0 dark:text-[#62D39A]" />
            <span className="truncate">Dias concluídos</span>
          </div>
          <p className="font-display text-lg sm:text-2xl font-bold text-[#231B15] tabular-nums leading-tight truncate dark:text-[#F5EFE1]">
            {streak.totalCompletedDays}
          </p>
          <p className="text-[10px] sm:text-[11px] font-semibold text-[#5C4C40] truncate dark:text-[#C9C0AE]">
            ≥{DAILY_STREAK_GOAL_MINUTES} min/dia
          </p>
        </div>
      </div>

      {/* Today's Goal + Warm Encouragement + Light Constancy Milestones */}
      <div className="p-4 rounded-xl border-2 border-[#231B15]/20 bg-[#F2EBD9] space-y-3 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5 min-w-0 flex-1">
            <p className="text-xs sm:text-sm font-bold text-[#231B15] flex items-center gap-1.5 dark:text-[#F5EFE1]">
              <Clock className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]" />
              <span>{encouragementText}</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-mono text-xs font-bold text-[#231B15] tabular-nums dark:text-[#F5EFE1]">
              {streak.todayEffectiveMinutes}/{DAILY_STREAK_GOAL_MINUTES} min hoje
            </span>
            {!streak.todayGoalMet && onNavigateToRead && (
              <button
                type="button"
                onClick={onNavigateToRead}
                className="min-h-[34px] px-3 py-1 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors dark:border-[#231B15] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
              >
                <Play className="w-3 h-3 shrink-0" />
                <span>Ler agora</span>
              </button>
            )}
          </div>
        </div>

        <div className="w-full h-2.5 rounded-full bg-[#DED3B7] border border-[#231B15]/25 overflow-hidden dark:border-[#8FA396]/35">
          <div
            className={`h-full transition-all duration-300 ${
              streak.todayGoalMet ? 'bg-[#145338]' : 'bg-[#D9910F]'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Light Constancy Milestones (3, 7, 14, 30 days) — visual encouragement only */}
        <div className="pt-2 border-t border-[#231B15]/12 space-y-2 dark:border-[#8FA396]/25">
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-[#3F3229] dark:text-[#C9C0AE]">
            <span className="inline-flex items-center gap-1 text-[#231B15] dark:text-[#F5EFE1]">
              <Flame className="w-3.5 h-3.5 text-[#D63B27] dark:text-[#FF8A7A]" />
              <span>Marcos de Constância</span>
            </span>
            <span>
              {nextMilestone
                ? `Próximo marco: ${nextMilestone} dias`
                : 'Todos os marcos de constância alcançados!'}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {CONSTANCY_MILESTONES.map((targetDays) => {
              const reachedNow = streak.currentStreak >= targetDays;
              const reachedEver = streak.longestStreak >= targetDays;
              const isNext = nextMilestone === targetDays;
              return (
                <div
                  key={targetDays}
                  className={`px-2 py-2 rounded-xl border-2 text-center transition-colors ${
                    reachedNow
                      ? 'border-[#145338] bg-[#145338] text-[#FAF5E8] dark:border-[#62D39A]'
                      : reachedEver
                      ? 'border-[#D9910F]/60 bg-[#F5CE52]/30 text-[#231B15] dark:text-[#F5EFE1]'
                      : isNext
                      ? 'border-[#231B15] bg-[#FAF5E8] text-[#231B15] dark:border-[#64766B] dark:bg-[#1B221E] dark:text-[#F5EFE1]'
                      : 'border-[#231B15]/15 bg-[#FAF5E8]/60 text-[#5C4C40] dark:border-[#8FA396]/25 dark:bg-[#1B221E]/60 dark:text-[#C9C0AE]'
                  }`}
                >
                  <div className="flex items-center justify-center gap-1 font-mono text-xs font-extrabold tabular-nums">
                    {reachedNow && (
                      <Check className="w-3 h-3 text-[#F5CE52] shrink-0" />
                    )}
                    <span>{targetDays}d</span>
                  </div>
                  <p
                    className={`text-[10px] font-semibold mt-0.5 ${
                      reachedNow ? 'text-[#F5CE52]' : 'text-[#5C4C40] dark:text-[#C9C0AE]'
                    }`}
                  >
                    {reachedNow
                      ? 'Ativo'
                      : reachedEver
                      ? 'Já alcançou'
                      : isNext
                      ? 'Próximo'
                      : 'Meta'}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Monthly Reading Calendar */}
      <div className="p-4 sm:p-5 rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_2px_0_#231B15] space-y-4 dark:border-[#64766B] dark:bg-[#1B221E] dark:shadow-[0_2px_0_#080B09]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold text-[#231B15] dark:text-[#F5EFE1]">
              Calendário de Leitura
            </h3>
            <p className="text-xs font-medium text-[#3F3229] tabular-nums dark:text-[#C9C0AE]">
              {monthGrid.label} · {monthGrid.completedDaysInMonth}{' '}
              {monthGrid.completedDaysInMonth === 1
                ? 'dia concluído'
                : 'dias concluídos'}{' '}
              · {monthGrid.totalMinutesInMonth} min no mês
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrevMonth}
              disabled={!canGoPrev}
              aria-label="Mês anterior"
              className="w-9 h-9 rounded-lg border-2 border-[#231915] bg-[#ebdcb9] text-[#231915] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer hover:bg-[#f8d35c] dark:border-[#64766B] dark:bg-[#2B3630] dark:text-[#F5EFE1] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleNextMonth}
              disabled={!canGoNext}
              aria-label="Próximo mês"
              className="w-9 h-9 rounded-lg border-2 border-[#231915] bg-[#ebdcb9] text-[#231915] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer hover:bg-[#f8d35c] dark:border-[#64766B] dark:bg-[#2B3630] dark:text-[#F5EFE1] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 7-column calendar header */}
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
          {WEEKDAY_LABELS.map((dayLabel) => (
            <div
              key={dayLabel}
              className="text-[10px] sm:text-xs font-bold text-[#554238] pb-1 dark:text-[#C9C0AE]"
            >
              {dayLabel}
            </div>
          ))}

          {monthGrid.cells.map((cell: CalendarDayCell, idx: number) => {
            if (!cell.dateKey || cell.dayOfMonth === null) {
              return <div key={`empty-${idx}`} className="aspect-square" />;
            }

            const isSelected = selectedDateKey === cell.dateKey;
            const statusClasses =
              cell.status === 'completed'
                ? 'bg-[#187a4e] text-[#fdf9ef] border-[#231915] dark:border-[#62D39A]'
                : cell.status === 'partial'
                ? 'bg-[#f8d35c]/70 text-[#231915] border-[#b45309]/60 dark:bg-[#F5CE52]/85 dark:text-[#1B140F] dark:border-[#F7D463]'
                : 'bg-[#f4ead2]/70 text-[#554238] border-[#231915]/15 dark:bg-[#232C27] dark:text-[#C9C0AE] dark:border-[#8FA396]/25';

            return (
              <button
                key={cell.dateKey}
                type="button"
                disabled={cell.isFuture}
                onClick={() => setSelectedDateKey(cell.dateKey!)}
                aria-label={`${formatReadableDateKey(cell.dateKey)}: ${
                  cell.status === 'completed'
                    ? `meta concluída com ${cell.totalEffectiveMinutes} minutos`
                    : cell.status === 'partial'
                    ? `leitura parcial com ${cell.totalEffectiveMinutes} minutos`
                    : 'sem leitura registrada'
                }`}
                className={`relative aspect-square min-h-[34px] sm:min-h-[40px] rounded-lg border text-xs font-mono font-bold tabular-nums flex flex-col items-center justify-center transition-colors ${statusClasses} ${
                  cell.isToday
                    ? 'ring-2 ring-[#231915] ring-offset-1 ring-offset-[#fdf9ef] dark:ring-offset-[#121714]'
                    : ''
                } ${
                  isSelected && !cell.isToday
                    ? 'ring-2 ring-[#1f56d6] ring-offset-1 ring-offset-[#fdf9ef] dark:ring-offset-[#121714]'
                    : ''
                } ${
                  cell.isFuture
                    ? 'opacity-35 cursor-default'
                    : 'cursor-pointer hover:brightness-95'
                }`}
              >
                <span>{cell.dayOfMonth}</span>
                {cell.status === 'completed' && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#fde047] mt-0.5"
                    aria-hidden="true"
                  />
                )}
                {cell.status === 'partial' && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#b45309] mt-0.5"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Day Detail */}
        {selectedDateKey && (
          <div className="px-3 py-2 rounded-lg border border-[#231915]/20 bg-[#f9f1de] text-xs text-[#231915] flex flex-wrap items-center justify-between gap-2 dark:border-[#8FA396]/25 dark:bg-[#212A25] dark:text-[#F5EFE1]">
            <span className="font-bold">
              {formatReadableDateKey(selectedDateKey)}
              {selectedDateKey === streak.todayKey ? ' (hoje)' : ''}
            </span>
            <span className="text-[#554238] font-semibold tabular-nums dark:text-[#C9C0AE]">
              {selectedDayRecord
                ? `${selectedDayRecord.totalEffectiveMinutes} min em ${
                    selectedDayRecord.sessionCount
                  } ${
                    selectedDayRecord.sessionCount === 1 ? 'sessão' : 'sessões'
                  } · ${
                    selectedDayRecord.goalMet
                      ? 'Meta concluída'
                      : 'Leitura parcial'
                  }`
                : 'Sem leitura registrada neste dia'}
            </span>
          </div>
        )}

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-[11px] font-semibold text-[#554238] dark:text-[#C9C0AE]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-[#187a4e] border border-[#231915] dark:border-[#64766B]" />
            <span>Meta concluída (≥{DAILY_STREAK_GOAL_MINUTES} min)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-[#f8d35c]/70 border border-[#b45309]/60" />
            <span>Leitura parcial (&lt;{DAILY_STREAK_GOAL_MINUTES} min)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-[#f4ead2]/70 border border-[#231915]/20 dark:border-[#8FA396]/25" />
            <span>Sem leitura</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-[#fdf9ef] ring-2 ring-[#231915] dark:bg-[#1E2621]" />
            <span>Hoje</span>
          </span>
        </div>
      </div>

      {/* Collapsible Rule & Timezone Explanation */}
      <div className="rounded-xl border border-[#231B15]/15 bg-[#F2EBD9]/55 overflow-hidden dark:border-[#8FA396]/25 dark:bg-[#212A25]/55">
        <button
          type="button"
          aria-expanded={streakRulesExpanded}
          onClick={() => setStreakRulesExpanded((v) => !v)}
          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[11px] font-semibold text-[#5C4C40] hover:text-[#231B15] cursor-pointer transition-colors dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
        >
          <span className="flex items-center gap-1.5 min-w-0 truncate">
            <Info className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]" />
            <span className="truncate font-bold text-[#231B15] dark:text-[#F5EFE1]">
              Como funciona a ofensiva de leitura
            </span>
          </span>
          <span className="inline-flex items-center gap-0.5 text-[10.5px] font-bold text-[#145338] shrink-0 whitespace-nowrap dark:text-[#62D39A]">
            <span>{streakRulesExpanded ? 'Ocultar' : 'Detalhes'}</span>
            {streakRulesExpanded ? (
              <ChevronUp className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </span>
        </button>
        {streakRulesExpanded && (
          <div className="px-3 pb-2.5 pt-2 border-t border-[#231B15]/10 text-[11px] text-[#5C4C40] space-y-1.5 leading-relaxed dark:border-[#8FA396]/25 dark:text-[#C9C0AE]">
            <p>
              Leia pelo menos{' '}
              <strong className="text-[#231B15] dark:text-[#F5EFE1]">
                {DAILY_STREAK_GOAL_MINUTES} minutos efetivos por dia
              </strong>{' '}
              no Timer (Leitura Livre ou Roleta, com ou sem livro vinculado).
              Várias sessões menores no mesmo dia são somadas automaticamente, e
              o tempo pausado nunca é contado.
            </p>
            <p>
              Fuso horário ativo:{' '}
              <strong className="text-[#231B15] font-mono dark:text-[#F5EFE1]">
                {streak.timeZone}
              </strong>
              . Sessões que atravessam a meia-noite contam uma única vez no dia
              em que forem finalizadas. Sessões do Modo Demonstração não
              participam da ofensiva.
            </p>
            {streak.hasLegacySessionsWithoutReliableTime && (
              <p className="text-[#7c2d12] font-semibold">
                Alguns registros muito antigos sem tempo efetivo confiável não
                foram usados para reconstruir dias anteriores, mantendo seu
                histórico honesto.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
