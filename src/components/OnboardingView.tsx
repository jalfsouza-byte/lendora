import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Cloud,
  Compass,
  Flame,
  HardDrive,
  Loader2,
  LogIn,
  LogOut,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Users,
} from 'lucide-react';
import { CharacterSelectionGrid } from '@/src/components/CharacterMascots';
import { LendoraLogo } from '@/src/components/LendoraLogo';
import { PrivacyBetaModal } from '@/src/components/PrivacyBetaModal';
import { ThemeToggleButton } from '@/src/components/ThemeToggleButton';
import type { ThemeMode } from '@/src/utils/theme';
import { BookCategoryField } from '@/src/components/library/BookCategoryField';
import { canonicalizeBookCategory } from '@/src/components/library/bookVisuals';
import {
  clearPreLoginReadingDraft,
  createPreLoginReadingDraft,
  formatPreLoginClock,
  loadPreLoginReadingDraft,
  PRE_LOGIN_GOAL_DURATION_MS,
  savePreLoginReadingDraft,
  type PreLoginReadingDraft,
  type PreLoginTimerMode,
} from '@/src/engine/preLoginReadingDraft';
import type {
  CloudAuthUser,
  PawnId,
  ReadingSessionSegment,
} from '@/src/types/game';
import {
  sanitizePawnIdForPlan,
  type PremiumFeatureKey,
  type UserPlanTier,
} from '@/src/types/plan';

type EntryStage = 'welcome' | 'create_account' | 'setup';

interface OnboardingViewProps {
  cloudUser?: CloudAuthUser | null;
  authBusy?: boolean;
  cloudConnecting?: boolean;
  allowGoogleSetup?: boolean;
  authError?: string | null;
  showRedirectFallback?: boolean;
  hasPendingClubInvite?: boolean;
  hasExistingLocalSave?: boolean;
  existingLocalPlayerName?: string;
  planTier?: UserPlanTier;
  initialStage?: EntryStage;
  onRequestPremium?: (feature: PremiumFeatureKey, contextLabel?: string) => void;
  onSignInGoogle?: () => void;
  onSignInGoogleForSetup?: () => void;
  onSignInGoogleRedirect?: () => void;
  onSignOutGoogle?: () => void;
  onContinueLocal?: () => void;
  onComplete: (input: {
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
  }) => void;
  themeMode?: ThemeMode;
  onToggleTheme?: () => void;
}

const READER_TITLES = [
  'Viajante de Histórias',
  'Guardião de Tomos',
  'Cartógrafo de Capítulos',
  'Cronista da Madrugada',
];

export const OnboardingView: React.FC<OnboardingViewProps> = ({
  cloudUser = null,
  authBusy = false,
  cloudConnecting = false,
  allowGoogleSetup = false,
  authError = null,
  showRedirectFallback = false,
  hasPendingClubInvite = false,
  hasExistingLocalSave = false,
  existingLocalPlayerName = '',
  planTier = 'free',
  initialStage,
  onRequestPremium,
  onSignInGoogle,
  onSignInGoogleForSetup,
  onSignInGoogleRedirect,
  onSignOutGoogle,
  onContinueLocal,
  onComplete,
  themeMode = 'light',
  onToggleTheme,
}) => {
  const [stage, setStage] = useState<EntryStage>(
    () =>
      initialStage ??
      (cloudUser && allowGoogleSetup && !cloudConnecting ? 'setup' : 'welcome')
  );
  const [showLocalInfo, setShowLocalInfo] = useState(false);

  // Pre-login immediate reading timer state (isolated from GameSaveData v6)
  const showPreLoginTimer =
    !cloudUser && !hasExistingLocalSave && !hasPendingClubInvite;
  const [timerMode, setTimerMode] = useState<PreLoginTimerMode>('goal_10');
  const [timerStatus, setTimerStatus] = useState<'idle' | 'running' | 'paused'>(
    'idle'
  );
  const [timerBookTitle, setTimerBookTitle] = useState('');
  const [accumulatedMs, setAccumulatedMs] = useState(0);
  const [sessionStartedAtMs, setSessionStartedAtMs] = useState<number | null>(
    null
  );
  const [lastResumedAtMs, setLastResumedAtMs] = useState<number | null>(null);
  const [pauseCount, setPauseCount] = useState(0);
  const [segments, setSegments] = useState<ReadingSessionSegment[]>([]);
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const [recordedDraft, setRecordedDraft] =
    useState<PreLoginReadingDraft | null>(() => loadPreLoginReadingDraft());

  const [name, setName] = useState(cloudUser?.displayName || '');
  const [readerTitle, setReaderTitle] = useState(READER_TITLES[0]);
  const [selectedPawn, setSelectedPawn] = useState<PawnId>('owl');
  const [includeBook, setIncludeBook] = useState(false);
  const [bookTitle, setBookTitle] = useState('');
  const [bookAuthor, setBookAuthor] = useState('');
  const [bookPages, setBookPages] = useState('240');
  const [bookGenre, setBookGenre] = useState('Fantasia');
  const [bookReward, setBookReward] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [showPrivacyBetaModal, setShowPrivacyBetaModal] = useState(false);

  // Tick the pre-login timer cleanly while running
  useEffect(() => {
    if (timerStatus !== 'running') return;
    setNowTickMs(Date.now());
    const intervalId = window.setInterval(() => {
      setNowTickMs(Date.now());
    }, 500);
    return () => window.clearInterval(intervalId);
  }, [timerStatus]);

  // Only open Explorer Setup after Google login when explicitly requested via "Primeiro acesso"
  useEffect(() => {
    if (cloudUser && allowGoogleSetup && !cloudConnecting) {
      setStage('setup');
      setName((prev) => prev || cloudUser.displayName || '');
    }
  }, [cloudUser, allowGoogleSetup, cloudConnecting]);

  const isAuthWorking = authBusy || cloudConnecting;

  const liveElapsedMs =
    timerStatus === 'running' && lastResumedAtMs !== null
      ? accumulatedMs + Math.max(0, nowTickMs - lastResumedAtMs)
      : accumulatedMs;

  const goalRemainingMs = Math.max(0, PRE_LOGIN_GOAL_DURATION_MS - liveElapsedMs);
  const goalReached = liveElapsedMs >= PRE_LOGIN_GOAL_DURATION_MS;
  const goalProgressPct = Math.min(
    100,
    Math.round((liveElapsedMs / PRE_LOGIN_GOAL_DURATION_MS) * 100)
  );
  const clockReadout =
    timerMode === 'goal_10' && !goalReached
      ? formatPreLoginClock(goalRemainingMs)
      : formatPreLoginClock(liveElapsedMs);

  const handleStartTimer = () => {
    const now = Date.now();
    setRecordedDraft(null);
    setSessionStartedAtMs(now);
    setAccumulatedMs(0);
    setLastResumedAtMs(now);
    setPauseCount(0);
    setSegments([]);
    setNowTickMs(now);
    setTimerStatus('running');
  };

  const handlePauseTimer = () => {
    if (timerStatus !== 'running' || lastResumedAtMs === null) return;
    const now = Date.now();
    const delta = Math.max(0, now - lastResumedAtMs);
    if (delta > 0) {
      setSegments((prev) =>
        [
          ...prev,
          { startedAtMs: lastResumedAtMs, endedAtMs: now, durationMs: delta },
        ].slice(-100)
      );
    }
    setAccumulatedMs((prev) => prev + delta);
    setLastResumedAtMs(null);
    setPauseCount((prev) => prev + 1);
    setNowTickMs(now);
    setTimerStatus('paused');
  };

  const handleResumeTimer = () => {
    if (timerStatus !== 'paused') return;
    const now = Date.now();
    setLastResumedAtMs(now);
    setNowTickMs(now);
    setTimerStatus('running');
  };

  const handleResetTimer = () => {
    setTimerStatus('idle');
    setAccumulatedMs(0);
    setSessionStartedAtMs(null);
    setLastResumedAtMs(null);
    setPauseCount(0);
    setSegments([]);
  };

  const commitRunningOrPausedTimerToDraft = (): PreLoginReadingDraft | null => {
    if (timerStatus === 'idle') {
      return recordedDraft;
    }
    const now = Date.now();
    const runningDelta =
      timerStatus === 'running' && lastResumedAtMs !== null
        ? Math.max(0, now - lastResumedAtMs)
        : 0;
    const totalElapsedMs = accumulatedMs + runningDelta;
    const closingSegments: ReadingSessionSegment[] =
      timerStatus === 'running' && lastResumedAtMs !== null && runningDelta > 0
        ? [
            ...segments,
            {
              startedAtMs: lastResumedAtMs,
              endedAtMs: now,
              durationMs: runningDelta,
            },
          ].slice(-100)
        : segments;

    setTimerStatus('idle');
    setAccumulatedMs(0);
    setLastResumedAtMs(null);

    if (totalElapsedMs < 1000) {
      setSessionStartedAtMs(null);
      setSegments([]);
      return recordedDraft;
    }

    const draft = createPreLoginReadingDraft({
      mode: timerMode,
      bookTitle: timerBookTitle,
      startedAtMs: sessionStartedAtMs ?? now - totalElapsedMs,
      completedAtMs: now,
      effectiveElapsedMs: totalElapsedMs,
      pauseCount,
      segments: closingSegments,
    });
    savePreLoginReadingDraft(draft);
    setRecordedDraft(draft);
    setSessionStartedAtMs(null);
    setSegments([]);
    return draft;
  };

  const handleFinishTimer = () => {
    commitRunningOrPausedTimerToDraft();
  };

  const handleClearRecordedDraft = () => {
    clearPreLoginReadingDraft();
    setRecordedDraft(null);
  };

  const handleGoogleSignInClick = () => {
    if (timerStatus !== 'idle') {
      commitRunningOrPausedTimerToDraft();
    }
    onSignInGoogle?.();
  };

  const handleEnterLocalMode = () => {
    if (timerStatus !== 'idle') {
      commitRunningOrPausedTimerToDraft();
    }
    if (hasExistingLocalSave && onContinueLocal) {
      onContinueLocal();
      return;
    }
    setStage('setup');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Escolha um nome de leitor para iniciar sua jornada.');
      return;
    }
    setErrorMsg('');
    const safePawn = sanitizePawnIdForPlan(selectedPawn, planTier, 'owl');
    onComplete({
      name: name.trim(),
      readerTitle: readerTitle.trim() || READER_TITLES[0],
      pawnId: safePawn,
      initialBook:
        includeBook && bookTitle.trim()
          ? {
              title: bookTitle.trim(),
              author: bookAuthor.trim() || 'Autor desconhecido',
              totalPages: parseInt(bookPages, 10) || 240,
              genre: canonicalizeBookCategory(bookGenre),
              personalReward: bookReward.trim(),
            }
          : undefined,
    });
  };

  const isWelcomeStage = stage === 'welcome';
  const isSetupStage = stage === 'setup';

  const recordedSummaryLabel = recordedDraft
    ? recordedDraft.effectiveElapsedMs >= 60_000
      ? `${Math.floor(recordedDraft.effectiveElapsedMs / 60_000)} min`
      : `${Math.max(1, Math.floor(recordedDraft.effectiveElapsedMs / 1000))}s`
    : '';
  const recordedQualified = Boolean(
    recordedDraft &&
      recordedDraft.effectiveElapsedMs >= PRE_LOGIN_GOAL_DURATION_MS
  );

  if (isWelcomeStage) {
    return (
      <div className="min-h-screen lendora-canvas relative flex flex-col items-center justify-between px-4 py-6 sm:px-6 sm:py-10">
        {onToggleTheme && (
          <div className="w-full max-w-[460px] flex justify-end mb-2">
            <ThemeToggleButton
              theme={themeMode}
              onToggle={onToggleTheme}
              variant="icon"
              testId="onboarding-theme-toggle"
            />
          </div>
        )}
        <div className="w-full flex-1 flex items-center justify-center">
          <main
            data-testid="entry-welcome-screen"
            className={`w-full ${
              showPreLoginTimer ? 'max-w-[460px]' : 'max-w-[420px]'
            } rounded-2xl border border-[#231B15]/15 bg-[#FAF5E8] px-5 py-6 sm:px-8 sm:py-8 shadow-[0_8px_30px_rgba(35,27,21,0.07)] space-y-6 dark:border-[#8FA396]/25 dark:bg-[#1B221E]`}
          >
            {/* Simple Editorial Header */}
            <header className="flex flex-col items-center text-center space-y-2.5">
              <h1 className="sr-only">Lendora — Leitura e Expedição</h1>
              <LendoraLogo size="lg" />
              <div className="space-y-1">
                <h2 className="font-display text-2xl sm:text-[26px] font-extrabold text-[#231B15] tracking-tight leading-tight text-balance dark:text-[#F5EFE1]">
                  Iniciar aventura
                </h2>
                <p className="text-sm text-[#5C4C40] dark:text-[#C9C0AE]">
                  {showPreLoginTimer
                    ? 'Comece a ler agora mesmo — sem precisar entrar antes.'
                    : 'Sua jornada de leitura no mapa.'}
                </p>
              </div>
            </header>

            {hasPendingClubInvite && (
              <div className="rounded-xl border border-[#231B15]/20 bg-[#F5CE52]/25 px-3.5 py-2.5 flex items-center gap-2.5 text-left dark:border-[#8FA396]/25">
                <Users
                  className="w-4 h-4 text-[#231B15] shrink-0 dark:text-[#F5EFE1]"
                  aria-hidden="true"
                />
                <p className="text-xs font-semibold text-[#231B15] leading-snug dark:text-[#F5EFE1]">
                  Convite de Clube pendente — entre com o Google para abrir.
                </p>
              </div>
            )}

            {/* Immediate Pre-Login Reading Timer (shown only for fresh visitors) */}
            {showPreLoginTimer && (
              <section
                data-testid="entry-instant-timer"
                aria-label="Cronômetro de leitura imediato"
                className="rounded-2xl border-2 border-[#231B15]/15 bg-[#F2EBD9]/75 p-4 sm:p-5 space-y-4 dark:border-[#8FA396]/25 dark:bg-[#212A25]/75"
              >
                {recordedDraft && timerStatus === 'idle' ? (
                  <div
                    data-testid="entry-timer-recorded-card"
                    className="space-y-3 text-center"
                  >
                    <div className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full bg-[#145338]/12 text-[#145338] text-xs font-extrabold dark:text-[#62D39A]">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {recordedQualified
                          ? `Meta de 10 min concluída · ${recordedSummaryLabel}`
                          : `Leitura registrada · ${recordedSummaryLabel}`}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <p className="font-display text-lg font-extrabold text-[#231B15] leading-snug dark:text-[#F5EFE1]">
                        {recordedQualified
                          ? 'Excelente sessão de leitura!'
                          : 'Ótimo começo de leitura!'}
                      </p>
                      {recordedDraft.bookTitle && (
                        <p className="text-xs font-bold text-[#145338] truncate dark:text-[#62D39A]">
                          Livro: {recordedDraft.bookTitle}
                        </p>
                      )}
                      <p className="text-xs text-[#4A3D33] leading-relaxed dark:text-[#C9C0AE]">
                        {recordedQualified
                          ? 'Entre com o Google ou no modo local abaixo para levar essa sessão direto para sua ofensiva, trilha e clubes.'
                          : 'Entre com o Google ou no modo local abaixo para guardar sua leitura. Com 10 min por dia, você acende a ofensiva, avança na trilha e alimenta clubes.'}
                      </p>
                    </div>

                    <div className="flex items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        data-testid="entry-timer-start-another-btn"
                        onClick={handleStartTimer}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#231B15]/25 bg-[#FAF5E8] hover:border-[#231B15] text-xs font-bold text-[#231B15] inline-flex items-center gap-1.5 cursor-pointer transition-colors dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                      >
                        <Play className="w-3.5 h-3.5 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                        <span>Ler mais</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleClearRecordedDraft}
                        className="min-h-[38px] px-2.5 py-1.5 text-xs font-semibold text-[#5C4C40] hover:text-[#231B15] underline underline-offset-4 cursor-pointer dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
                      >
                        Descartar
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Quick Mode Toggle */}
                    <div
                      role="group"
                      aria-label="Modo do cronômetro"
                      className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#FAF5E8] border border-[#231B15]/12 dark:bg-[#1B221E] dark:border-[#8FA396]/25"
                    >
                      <button
                        type="button"
                        data-testid="entry-timer-mode-goal10"
                        aria-pressed={timerMode === 'goal_10'}
                        onClick={() => setTimerMode('goal_10')}
                        className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          timerMode === 'goal_10'
                            ? 'bg-[#145338] text-[#FAF5E8] shadow-xs'
                            : 'text-[#4A3D33] hover:text-[#231B15] dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]'
                        }`}
                      >
                        <Flame
                          className={`w-3.5 h-3.5 shrink-0 ${
                            timerMode === 'goal_10'
                              ? 'text-[#F5CE52]'
                              : 'text-[#D63B27] dark:text-[#FF8A7A]'
                          }`}
                          aria-hidden="true"
                        />
                        <span>Meta de 10 min</span>
                      </button>
                      <button
                        type="button"
                        data-testid="entry-timer-mode-free"
                        aria-pressed={timerMode === 'free_reading'}
                        onClick={() => setTimerMode('free_reading')}
                        className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          timerMode === 'free_reading'
                            ? 'bg-[#145338] text-[#FAF5E8] shadow-xs'
                            : 'text-[#4A3D33] hover:text-[#231B15] dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]'
                        }`}
                      >
                        <Clock
                          className={`w-3.5 h-3.5 shrink-0 ${
                            timerMode === 'free_reading'
                              ? 'text-[#F5CE52]'
                              : 'text-[#145338] dark:text-[#62D39A]'
                          }`}
                          aria-hidden="true"
                        />
                        <span>Leitura Livre</span>
                      </button>
                    </div>

                    {/* Clock Readout */}
                    <div className="text-center space-y-2 py-1">
                      <div
                        data-testid="entry-timer-clock"
                        className="font-display text-4xl sm:text-[44px] font-extrabold tracking-tight text-[#231B15] tabular-nums leading-none dark:text-[#F5EFE1]"
                      >
                        {clockReadout}
                      </div>
                      <p className="text-xs font-semibold text-[#5C4C40] dark:text-[#C9C0AE]">
                        {timerStatus === 'running'
                          ? goalReached
                            ? 'Meta de 10 min atingida — continue no seu ritmo!'
                            : timerMode === 'goal_10'
                              ? 'Lendo agora · contagem regressiva de 10 min'
                              : 'Lendo agora · tempo livre correndo'
                          : timerStatus === 'paused'
                            ? 'Leitura pausada · retome ou registre seu tempo'
                            : timerMode === 'goal_10'
                              ? '10 minutos bastam para acender sua ofensiva diária'
                              : 'Leia no seu ritmo, sem limite de tempo'}
                      </p>

                      {timerMode === 'goal_10' && timerStatus !== 'idle' && (
                        <div className="w-full h-1.5 rounded-full bg-[#231B15]/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#145338] transition-all duration-300"
                            style={{ width: `${goalProgressPct}%` }}
                          />
                        </div>
                      )}
                    </div>

                    {/* Discreet Optional Book Input (never blocks starting) */}
                    <div className="relative">
                      <BookOpen
                        className="w-4 h-4 text-[#5C4C40]/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        data-testid="entry-timer-book-input"
                        aria-label="Livro em leitura (opcional)"
                        value={timerBookTitle}
                        onChange={(e) => setTimerBookTitle(e.target.value)}
                        placeholder="Livro em leitura (opcional)"
                        maxLength={120}
                        className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#231B15]/20 bg-[#FAF5E8] text-xs sm:text-sm text-[#231B15] placeholder:text-[#5C4C40]/70 font-medium focus:outline-none focus:border-[#145338] focus:ring-2 focus:ring-[#145338]/25 dark:border-[#8FA396]/25 dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:placeholder:text-[#9F9584]"
                      />
                    </div>

                    {/* Timer Controls */}
                    {timerStatus === 'idle' ? (
                      <button
                        type="button"
                        data-testid="entry-timer-start-btn"
                        onClick={handleStartTimer}
                        className="board-button w-full bg-[#F5CE52] hover:bg-[#ebc13a] text-[#231B15] px-5 py-3 min-h-[48px] rounded-xl text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#145338]"
                      >
                        <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                        <span>Iniciar leitura agora</span>
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          {timerStatus === 'running' ? (
                            <button
                              type="button"
                              data-testid="entry-timer-pause-btn"
                              onClick={handlePauseTimer}
                              className="min-h-[46px] px-3 py-2.5 rounded-xl border-2 border-[#231B15]/25 bg-[#FAF5E8] hover:border-[#231B15] text-xs sm:text-sm font-extrabold text-[#231B15] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                            >
                              <Pause className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>Pausar</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              data-testid="entry-timer-resume-btn"
                              onClick={handleResumeTimer}
                              className="min-h-[46px] px-3 py-2.5 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#ebc13a] text-xs sm:text-sm font-extrabold text-[#231B15] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors dark:border-[#231B15]"
                            >
                              <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                              <span>Continuar</span>
                            </button>
                          )}

                          <button
                            type="button"
                            data-testid="entry-timer-finish-btn"
                            onClick={handleFinishTimer}
                            className="board-button min-h-[46px] px-3 py-2.5 rounded-xl bg-[#145338] hover:bg-[#0f422c] text-[#FAF5E8] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Square className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                            <span>Registrar tempo</span>
                          </button>
                        </div>

                        {timerStatus === 'paused' && (
                          <div className="flex justify-center">
                            <button
                              type="button"
                              onClick={handleResetTimer}
                              className="min-h-[34px] px-2.5 inline-flex items-center gap-1 text-xs font-semibold text-[#5C4C40] hover:text-[#231B15] cursor-pointer dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
                            >
                              <RotateCcw className="w-3 h-3" aria-hidden="true" />
                              <span>Reiniciar cronômetro</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Concise Habit Value Proposition */}
                    <p className="text-[11px] sm:text-xs text-[#5C4C40] text-center leading-snug dark:text-[#C9C0AE]">
                      10 min por dia alimentam sua ofensiva, a trilha no mapa e clubes quando você entrar.
                    </p>
                  </>
                )}
              </section>
            )}

            {authError && (
              <div
                role="alert"
                className="rounded-xl border border-[#D63B27]/50 bg-[#D63B27]/10 px-3.5 py-2.5 text-xs font-semibold text-[#9c1d12] text-center"
              >
                {authError}
              </div>
            )}

            {/* Clean Vertical Action List (Google or Local Mode right below timer) */}
            <div className="space-y-3">
              {showPreLoginTimer && (
                <div className="flex items-center gap-2.5" aria-hidden="true">
                  <span className="h-px flex-1 bg-[#231B15]/12" />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C4C40]/85">
                    {recordedDraft
                      ? 'Salvar sua leitura na jornada'
                      : 'Ou entre na sua conta'}
                  </span>
                  <span className="h-px flex-1 bg-[#231B15]/12" />
                </div>
              )}

              {onSignInGoogle && (
                <button
                  type="button"
                  data-testid="entry-action-google-signin"
                  disabled={isAuthWorking}
                  onClick={handleGoogleSignInClick}
                  className="board-button w-full bg-[#145338] hover:bg-[#0f422c] text-[#FAF5E8] px-5 py-3.5 min-h-[50px] rounded-xl text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2.5 cursor-pointer whitespace-nowrap disabled:opacity-60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#F5CE52]"
                >
                  {isAuthWorking ? (
                    <Loader2
                      className="w-4 h-4 animate-spin shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <LogIn
                      className="w-4 h-4 text-[#F5CE52] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {cloudConnecting ? 'Entrando...' : 'Entrar com Google'}
                  </span>
                </button>
              )}

              {showRedirectFallback && onSignInGoogleRedirect && (
                <button
                  type="button"
                  disabled={isAuthWorking}
                  onClick={onSignInGoogleRedirect}
                  className="w-full min-h-[40px] px-3 py-1.5 text-xs font-semibold text-[#145338] hover:text-[#0f422c] underline underline-offset-4 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] rounded-lg dark:text-[#62D39A]"
                >
                  Usar login por redirecionamento
                </button>
              )}

              <button
                type="button"
                data-testid="entry-action-local-mode"
                disabled={isAuthWorking}
                onClick={handleEnterLocalMode}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl border-2 border-[#231B15]/25 bg-transparent hover:bg-[#F2EBD9] hover:border-[#231B15] text-[#231B15] text-sm sm:text-base font-bold inline-flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#8FA396]/35 dark:hover:bg-[#2B3630] dark:text-[#F5EFE1]"
              >
                <span className="truncate">
                  {hasExistingLocalSave
                    ? existingLocalPlayerName
                      ? `Continuar no modo local · ${existingLocalPlayerName}`
                      : 'Continuar no modo local'
                    : 'Entrar no modo local'}
                </span>
              </button>

              {/* Discreet Expandable Local Mode Info (Closed by Default) */}
              <div
                data-testid="local-mode-info-accordion"
                className="flex flex-col items-center pt-0.5"
              >
                <button
                  type="button"
                  data-testid="local-mode-info-toggle"
                  aria-expanded={showLocalInfo}
                  aria-controls="local-mode-info-panel"
                  onClick={() => setShowLocalInfo((prev) => !prev)}
                  className="min-h-[38px] px-2.5 inline-flex items-center justify-center gap-1 text-xs font-semibold text-[#5C4C40] hover:text-[#145338] cursor-pointer whitespace-nowrap transition-colors rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:text-[#C9C0AE] dark:hover:text-[#62D39A]"
                >
                  <span>O que é o modo local?</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                      showLocalInfo ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {showLocalInfo && (
                  <div
                    id="local-mode-info-panel"
                    data-testid="local-mode-info-panel"
                    className="mt-1.5 w-full rounded-xl border border-[#231B15]/12 bg-[#F2EBD9]/75 px-3.5 py-2.5 text-left text-xs text-[#4A3D33] space-y-1 leading-relaxed dark:border-[#8FA396]/25 dark:bg-[#212A25]/75 dark:text-[#C9C0AE]"
                  >
                    <p>Salvo só neste navegador, sem nuvem.</p>
                    <p>Amigos e clubes online exigem conta Google.</p>
                    <p>Você pode vincular o Google depois nas Configurações.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Tertiary Discreet First-Access Action */}
            <div className="pt-3 border-t border-[#231B15]/10 flex justify-center dark:border-[#8FA396]/25">
              <button
                type="button"
                data-testid="entry-action-create-account"
                disabled={isAuthWorking}
                onClick={() => {
                  if (timerStatus !== 'idle') {
                    commitRunningOrPausedTimerToDraft();
                  }
                  setStage('create_account');
                }}
                className="min-h-[42px] px-3 inline-flex items-center justify-center text-xs font-semibold text-[#5C4C40] hover:text-[#145338] underline underline-offset-4 decoration-[#231B15]/30 hover:decoration-[#145338] cursor-pointer whitespace-nowrap transition-colors disabled:opacity-60 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:text-[#C9C0AE] dark:hover:text-[#62D39A]"
              >
                Primeiro acesso
              </button>
            </div>
          </main>
        </div>

        {/* Discreet Privacy & Beta Footer */}
        <footer className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#5C4C40] dark:text-[#C9C0AE]">
          <span>Lendora · Beta</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setShowPrivacyBetaModal(true)}
            className="min-h-[36px] px-1 inline-flex items-center gap-1 font-semibold text-[#231B15] underline underline-offset-4 decoration-[#231B15]/35 hover:text-[#145338] hover:decoration-[#145338] cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] rounded dark:text-[#F5EFE1] dark:hover:text-[#62D39A]"
          >
            <ShieldCheck
              className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]"
              aria-hidden="true"
            />
            <span>Privacidade &amp; Beta</span>
          </button>
        </footer>

        <PrivacyBetaModal
          isOpen={showPrivacyBetaModal}
          onClose={() => setShowPrivacyBetaModal(false)}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen lendora-canvas relative flex items-center justify-center p-3 sm:p-8">
      <div
        className={`relative z-10 w-full ${
          isSetupStage ? 'max-w-5xl' : 'max-w-xl'
        } collectible-card rounded-2xl overflow-hidden bg-[#F2EBD9] dark:bg-[#212A25]`}
      >
        {/* Official Lendora Institutional Forest Green Header */}
        <div className="bg-[#145338] text-[#FAF5E8] px-5 sm:px-8 py-5 border-b-2 border-[#231B15] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 dark:border-[#64766B]">
          <div className="flex flex-col items-start gap-1.5">
            <h1 className="sr-only">Lendora — Leitura e Expedição</h1>
            <LendoraLogo size="lg" plaque />
            <p className="text-xs font-bold tracking-wide text-[#F5CE52]">
              Leitura e Expedição
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs sm:text-sm text-[#FAF5E8]/90 font-medium">
            <Compass className="w-4 h-4 text-[#F5CE52] shrink-0" aria-hidden="true" />
            <span>Cronômetro · Estante virtual · Mapa e Clubes</span>
          </div>
        </div>

        {/* STAGE 2: GUIDED CREATE ACCOUNT (PRIMEIRO ACESSO) */}
        {stage === 'create_account' && (
          <div
            data-testid="entry-create-account-screen"
            className="p-5 sm:p-8 space-y-6 bg-[#FAF5E8] dark:bg-[#1B221E]"
          >
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStage('welcome')}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#231B15]/25 bg-[#F2EBD9] hover:border-[#231B15] text-xs font-bold text-[#231B15] inline-flex items-center gap-1.5 cursor-pointer transition-colors dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Voltar</span>
              </button>
              <span className="text-xs font-bold text-[#145338] dark:text-[#62D39A]">
                Primeiro acesso
              </span>
            </div>

            <div className="space-y-1.5">
              <h2 className="font-display text-2xl font-extrabold text-[#231B15] dark:text-[#F5EFE1]">
                Crie sua conta e monte seu explorador
              </h2>
              <p className="text-sm text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
                Conecte com o Google para salvar na nuvem e liberar amigos e clubes — em seguida você escolhe seu apelido e mascote.
              </p>
            </div>

            {authError && (
              <div
                role="alert"
                className="rounded-xl border-2 border-[#D63B27] bg-[#D63B27]/10 px-4 py-3 text-xs sm:text-sm font-bold text-[#9c1d12] dark:border-[#FF8A7A]"
              >
                {authError}
              </div>
            )}

            <div className="space-y-3">
              {(onSignInGoogleForSetup || onSignInGoogle) && (
                <button
                  type="button"
                  data-testid="create-account-google-btn"
                  disabled={isAuthWorking}
                  onClick={onSignInGoogleForSetup ?? onSignInGoogle}
                  className="board-button w-full bg-[#145338] hover:bg-[#0f422c] text-[#FAF5E8] px-5 py-3.5 min-h-[50px] rounded-xl text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#F5CE52]"
                >
                  {isAuthWorking ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Cloud className="w-4 h-4 text-[#F5CE52]" aria-hidden="true" />
                  )}
                  <span>
                    {cloudConnecting ? 'Conectando...' : 'Criar conta com Google'}
                  </span>
                </button>
              )}

              {showRedirectFallback && onSignInGoogleRedirect && (
                <button
                  type="button"
                  disabled={isAuthWorking}
                  onClick={onSignInGoogleRedirect}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#231B15]/25 bg-[#F2EBD9] text-[#231B15] text-xs font-bold cursor-pointer whitespace-nowrap dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                >
                  Continuar por redirecionamento
                </button>
              )}

              <button
                type="button"
                data-testid="create-account-local-fallback-btn"
                onClick={() => setStage('setup')}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border-2 border-[#231B15]/25 bg-transparent hover:bg-[#F2EBD9] hover:border-[#231B15] text-sm font-bold text-[#231B15] cursor-pointer whitespace-nowrap transition-colors dark:border-[#8FA396]/35 dark:hover:bg-[#2B3630] dark:text-[#F5EFE1]"
              >
                Criar perfil no modo local
              </button>
            </div>
          </div>
        )}

        {/* STAGE 3: EXPLORER & CHARACTER SETUP */}
        {stage === 'setup' && (
          <form
            onSubmit={handleSubmit}
            data-testid="onboarding-setup-form"
            className="p-5 sm:p-10 space-y-8 bg-[#FAF5E8] dark:bg-[#1B221E]"
          >
            {hasPendingClubInvite && (
              <div className="p-4 rounded-2xl border-2 border-[#231B15] bg-[#F5CE52]/35 flex items-start gap-3 shadow-[0_3px_0_#231B15] dark:border-[#64766B] dark:shadow-[0_3px_0_#080B09]">
                <div className="w-10 h-10 rounded-xl border-2 border-[#231B15] bg-[#231B15] text-[#F5CE52] flex items-center justify-center shrink-0 dark:border-[#64766B]">
                  <Users className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="font-display font-bold text-sm sm:text-base text-[#231B15] dark:text-[#F5EFE1]">
                    Você recebeu um convite para um Clube de Aventura!
                  </p>
                  <p className="text-xs text-[#231B15]/85 leading-snug mt-0.5">
                    Seu convite foi guardado com segurança. Complete sua ficha de explorador abaixo para abrir o convite e solicitar entrada.
                  </p>
                </div>
              </div>
            )}

            {recordedDraft && (
              <div
                data-testid="setup-pending-reading-draft-banner"
                className="px-4 py-3 rounded-xl border border-[#145338]/30 bg-[#145338]/10 text-xs font-semibold text-[#145338] flex items-center gap-2.5 dark:border-[#62D39A]/30 dark:text-[#62D39A]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Sua leitura inicial ({recordedSummaryLabel}
                  {recordedDraft.bookTitle ? ` · ${recordedDraft.bookTitle}` : ''}) será importada automaticamente ao entrar no tabuleiro.
                </span>
              </div>
            )}

            {cloudUser ? (
              <div className="space-y-4">
                <div className="px-4 py-3 rounded-xl border-2 border-[#187a4e] bg-[#dcfce7] text-xs font-bold text-[#166534] flex flex-wrap items-center justify-between gap-2 dark:border-[#62D39A] dark:text-[#62D39A]">
                  <div className="flex items-center gap-2 min-w-0">
                    <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="break-words">
                      Conectado como {cloudUser.displayName} ({cloudUser.email}). Complete sua ficha abaixo para salvar na nuvem.
                    </span>
                  </div>
                  {onSignOutGoogle && (
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={onSignOutGoogle}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#166534]/35 bg-white/80 hover:bg-white text-[#166534] text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 dark:bg-[#232C27]/80 dark:hover:bg-[#2B3630] dark:text-[#62D39A]"
                    >
                      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Trocar conta</span>
                    </button>
                  )}
                </div>

                <div
                  className="flex items-center gap-3"
                  role="separator"
                  aria-label="Conta conectada. Agora crie seu perfil"
                >
                  <span className="h-px flex-1 bg-[#187a4e]/30" aria-hidden="true" />
                  <span className="text-xs font-bold tracking-wide text-[#166534] text-center sm:whitespace-nowrap dark:text-[#62D39A]">
                    Conta conectada · Agora crie seu perfil
                  </span>
                  <span className="h-px flex-1 bg-[#187a4e]/30" aria-hidden="true" />
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#231B15]/15 dark:border-[#8FA396]/25">
                <button
                  type="button"
                  onClick={() => setStage('welcome')}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#231B15]/25 bg-[#F2EBD9] hover:border-[#231B15] text-xs font-bold text-[#231B15] inline-flex items-center gap-1.5 cursor-pointer transition-colors dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Voltar às opções de acesso</span>
                </button>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#5C4C40] dark:text-[#C9C0AE]">
                  <HardDrive className="w-3.5 h-3.5 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                  <span>Modo local · Salvo neste navegador</span>
                </span>
              </div>
            )}

            {/* Step 1: Identity */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-5 space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#231915] dark:text-[#F5EFE1]">
                    01. Ficha do Explorador
                  </h2>
                  <p className="text-sm text-[#554238] mt-1 dark:text-[#C9C0AE]">
                    {cloudUser
                      ? 'Personalize seu perfil de leitor para registrar suas voltas no tabuleiro e troféus.'
                      : 'Seu progresso ficará salvo neste navegador e você poderá conectar uma conta Google depois sem perder nada.'}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="reader-name"
                    className="block text-sm font-bold text-[#231915] mb-1.5 dark:text-[#F5EFE1]"
                  >
                    Nome do leitor
                  </label>
                  <input
                    id="reader-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Clara, João, Helena..."
                    maxLength={40}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border-2 border-[#231915] bg-[#fdf9ef] text-[#231915] font-medium focus:outline-none focus:ring-2 focus:ring-[#145338] dark:border-[#64766B] dark:bg-[#1E2621] dark:text-[#F5EFE1]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reader-title"
                    className="block text-sm font-bold text-[#231915] mb-1.5 dark:text-[#F5EFE1]"
                  >
                    Título na guilda
                  </label>
                  <input
                    id="reader-title"
                    type="text"
                    value={readerTitle}
                    onChange={(e) => setReaderTitle(e.target.value)}
                    maxLength={45}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border-2 border-[#231915] bg-[#fdf9ef] text-[#231915] font-medium focus:outline-none focus:ring-2 focus:ring-[#145338] dark:border-[#64766B] dark:bg-[#1E2621] dark:text-[#F5EFE1]"
                  />
                  <div className="flex flex-wrap gap-2 mt-2">
                    {READER_TITLES.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setReaderTitle(t)}
                        className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-xl border-2 border-[#231B15] transition-colors cursor-pointer dark:border-[#64766B] ${
                          readerTitle === t
                            ? 'bg-[#145338] text-[#FAF5E8] shadow-[0_2px_0_#231B15] dark:shadow-[0_2px_0_#080B09]'
                            : 'bg-[#F2EBD9] text-[#231B15] hover:bg-[#F5CE52] dark:bg-[#212A25] dark:text-[#F5EFE1] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Optional First Book Toggle */}
                <div className="pt-2 border-t border-[#231915]/20 dark:border-[#8FA396]/25">
                  <button
                    type="button"
                    onClick={() => setIncludeBook((v) => !v)}
                    className="flex items-center gap-2.5 min-h-[40px] text-sm font-bold text-[#145338] hover:text-[#0f422c] cursor-pointer dark:text-[#62D39A]"
                  >
                    <BookOpen className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {includeBook
                        ? 'Ocultar cadastro de primeiro livro'
                        : 'Cadastrar meu livro atual agora (opcional)'}
                    </span>
                  </button>

                  {includeBook && (
                    <div className="mt-4 p-4 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] space-y-3 dark:border-[#64766B] dark:bg-[#1E2621]">
                      <input
                        type="text"
                        value={bookTitle}
                        onChange={(e) => setBookTitle(e.target.value)}
                        placeholder="Título do livro"
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#231915] bg-white text-sm dark:border-[#64766B] dark:bg-[#232C27]"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={bookAuthor}
                          onChange={(e) => setBookAuthor(e.target.value)}
                          placeholder="Autor(a)"
                          className="min-h-[40px] px-3 py-2 rounded-lg border border-[#231915] bg-white text-sm dark:border-[#64766B] dark:bg-[#232C27]"
                        />
                        <input
                          type="number"
                          min={10}
                          max={3000}
                          value={bookPages}
                          onChange={(e) => setBookPages(e.target.value)}
                          placeholder="Páginas"
                          className="min-h-[40px] px-3 py-2 rounded-lg border border-[#231915] bg-white text-sm tabular-nums dark:border-[#64766B] dark:bg-[#232C27]"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <BookCategoryField
                          id="onboarding-book-genre"
                          value={bookGenre}
                          onChange={setBookGenre}
                          ariaLabel="Categoria do primeiro livro"
                          selectClassName="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#231915] bg-white text-sm cursor-pointer dark:border-[#64766B] dark:bg-[#232C27]"
                          inputClassName="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#231915] bg-white text-sm dark:border-[#64766B] dark:bg-[#232C27]"
                          customPlaceholder="Outra categoria..."
                        />
                        <input
                          type="text"
                          value={bookReward}
                          onChange={(e) => setBookReward(e.target.value)}
                          placeholder="Recompensa ao concluir"
                          className="min-h-[40px] px-3 py-2 rounded-lg border border-[#231915] bg-white text-sm dark:border-[#64766B] dark:bg-[#232C27]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Step 2: Pawn Selection */}
              <div className="lg:col-span-7 space-y-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#231915] dark:text-[#F5EFE1]">
                    02. Escolha seu Personagem
                  </h2>
                  <p className="text-sm text-[#554238] mt-1 dark:text-[#C9C0AE]">
                    Seu peão em silhueta livre estilo adesivo percorrerá as 160 casas dos 4 territórios da Grande Expedição com contorno dourado exclusivo.
                  </p>
                </div>

                <CharacterSelectionGrid
                  selectedPawnId={selectedPawn}
                  onSelect={setSelectedPawn}
                  planTier={planTier}
                  onRequestPremium={onRequestPremium}
                />
              </div>
            </div>

            {errorMsg && (
              <p className="text-sm font-bold text-[#d63628] dark:text-[#FF8A7A]" role="alert">
                {errorMsg}
              </p>
            )}

            {/* Bottom Action Strip */}
            <div className="pt-4 border-t-2 border-[#231B15]/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 dark:border-[#8FA396]/25">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[#5C4C40] dark:text-[#C9C0AE]">
                <Sparkles className="w-4 h-4 text-[#D63B27] shrink-0 dark:text-[#FF8A7A]" aria-hidden="true" />
                <span>
                  {cloudUser
                    ? 'Sincronizado automaticamente na sua conta Google'
                    : 'Progresso salvo localmente neste navegador · Funciona offline'}
                </span>
              </div>

              <button
                type="submit"
                className="board-button bg-[#F5CE52] text-[#231B15] px-7 py-3 min-h-[46px] rounded-xl font-extrabold text-base cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#145338]"
              >
                Entrar no Tabuleiro
              </button>
            </div>
          </form>
        )}

        {/* Discreet Privacy & Beta Footer */}
        <footer className="px-5 sm:px-8 py-3 bg-[#F2EBD9] border-t border-[#231B15]/15 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C4C40] dark:bg-[#212A25] dark:border-[#8FA396]/25 dark:text-[#C9C0AE]">
          <span>Lendora · Versão Beta · Seus livros começam privados por padrão</span>
          <button
            type="button"
            onClick={() => setShowPrivacyBetaModal(true)}
            className="min-h-[36px] px-1.5 inline-flex items-center gap-1.5 font-semibold text-[#231B15] underline underline-offset-4 decoration-[#231B15]/40 hover:text-[#145338] hover:decoration-[#145338] cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] rounded dark:text-[#F5EFE1] dark:hover:text-[#62D39A]"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]" aria-hidden="true" />
            <span>Privacidade &amp; Beta</span>
          </button>
        </footer>
      </div>

      <PrivacyBetaModal
        isOpen={showPrivacyBetaModal}
        onClose={() => setShowPrivacyBetaModal(false)}
      />
    </div>
  );
};
