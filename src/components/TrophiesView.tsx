import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Flame,
  Gift,
  Lock,
  Plus,
  Share2,
  Sparkles,
} from 'lucide-react';
import { TROPHY_CATALOG } from '@/src/config/gameConfig';
import { COIN_REWARDS_CONFIG } from '@/src/engine/coinEconomy';
import type { ReadingStreakSummary } from '@/src/engine/readingStreak';
import type {
  GameSaveData,
  PersonalRewardRecord,
  TrophyDefinition,
  TrophyUnlock,
} from '@/src/types/game';
import {
  buildStreakCelebrationEvent,
  buildTrophyCelebrationEvent,
  type CelebrationEvent,
} from '@/src/components/trophies/celebrationEngine';
import {
  computeAllTrophiesProgress,
  getTrophyVisualTheme,
} from '@/src/components/trophies/trophyProgress';
import { TrophyReliquaryEmblem } from '@/src/components/trophies/TrophyReliquaryEmblem';

type TrophyFilter = 'all' | 'unlocked' | 'locked';

interface TrophiesViewProps {
  saveData?: GameSaveData;
  streakSummary?: ReadingStreakSummary;
  unlockedTrophies: TrophyUnlock[];
  personalRewards: PersonalRewardRecord[];
  onToggleClaimReward: (rewardId: string) => void;
  onAddStandaloneReward: (title: string) => void;
  onOpenCelebration?: (event: CelebrationEvent) => void;
  onBack?: () => void;
  backLabel?: string;
}

export const TrophiesView: React.FC<TrophiesViewProps> = ({
  saveData,
  streakSummary,
  unlockedTrophies,
  personalRewards,
  onToggleClaimReward,
  onAddStandaloneReward,
  onOpenCelebration,
  onBack,
  backLabel = 'Voltar',
}) => {
  const [newRewardTitle, setNewRewardTitle] = useState('');
  const [filter, setFilter] = useState<TrophyFilter>('all');

  const unlockedMap = useMemo(
    () => new Map(unlockedTrophies.map((t) => [t.trophyId, t.unlockedAt])),
    [unlockedTrophies]
  );

  const progressByTrophyId = useMemo(() => {
    if (!saveData) return null;
    return computeAllTrophiesProgress(saveData, streakSummary?.todayKey);
  }, [saveData, streakSummary?.todayKey]);

  const visibleCatalog = useMemo(
    () =>
      TROPHY_CATALOG.filter(
        (trophy) => trophy.id !== 'epic_hero' || unlockedMap.has('epic_hero')
      ),
    [unlockedMap]
  );

  const unlockedCount = visibleCatalog.filter((t) => unlockedMap.has(t.id)).length;
  const totalCount = visibleCatalog.length;
  const collectionPercent =
    totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;

  const filteredTrophies = useMemo(() => {
    return visibleCatalog.filter((trophy) => {
      const isUnlocked = unlockedMap.has(trophy.id);
      if (filter === 'unlocked') return isUnlocked;
      if (filter === 'locked') return !isUnlocked;
      return true;
    });
  }, [filter, unlockedMap, visibleCatalog]);

  const playerName = saveData?.profile.name || 'Explorador';

  const handleOpenTrophyCelebration = (trophy: TrophyDefinition) => {
    if (!onOpenCelebration) return;
    const theme = getTrophyVisualTheme(trophy);
    onOpenCelebration(
      buildTrophyCelebrationEvent({
        trophy,
        unlockedAt: unlockedMap.get(trophy.id) ?? null,
        playerName,
        pawnId: saveData?.profile.pawnId,
        accentHex: theme.accentHex,
        isReplay: true,
      })
    );
  };

  const handleShareCurrentStreak = () => {
    if (!onOpenCelebration || !streakSummary) return;
    const streakDays = Math.max(1, streakSummary.currentStreak);
    const isMilestone = streakDays >= 3;
    onOpenCelebration(
      buildStreakCelebrationEvent({
        kind: isMilestone ? 'streak_milestone' : 'daily_goal',
        streakDays,
        todayKey: streakSummary.todayKey,
        todayMinutes: streakSummary.todayEffectiveMinutes,
        playerName,
        pawnId: saveData?.profile.pawnId,
        isReplay: true,
      })
    );
  };

  const handleAddReward = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRewardTitle.trim()) return;
    onAddStandaloneReward(newRewardTitle.trim());
    setNewRewardTitle('');
  };

  const canShareStreak = Boolean(
    onOpenCelebration &&
      streakSummary &&
      (streakSummary.currentStreak > 0 || streakSummary.todayGoalMet)
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
      {onBack && (
        <div>
          <button
            type="button"
            data-testid="trophies-back-button"
            onClick={onBack}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border-2 border-[#231B15]/30 bg-[#F2EBD9] hover:bg-[#F5CE52] hover:border-[#231B15] text-xs font-extrabold text-[#231B15] inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:text-[#F5EFE1]"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{backLabel}</span>
          </button>
        </div>
      )}
      {/* Trophies & Virtual Relics Reliquary */}
      <section className="collectible-card rounded-2xl p-5 sm:p-8 bg-[#FAF5E8] border-2 border-[#231B15] space-y-6 dark:bg-[#1B221E] dark:border-[#64766B]">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b-2 border-[#231B15]/15 dark:border-[#8FA396]/25">
          <div className="space-y-1">
            <p className="text-xs font-bold text-[#D63B27] dark:text-[#FF8A7A]">
              Galeria de Conquistas e Relíquias do Tabuleiro
            </p>
            <h1 className="font-display text-2xl sm:text-4xl font-bold text-[#231B15] text-balance dark:text-[#F5EFE1]">
              Sala de Troféus e Recompensas
            </h1>
            <p className="text-xs sm:text-sm text-[#554238] dark:text-[#C9C0AE]">
              Cada relíquia marca um capítulo da sua jornada literária e rende{' '}
              <strong className="text-[#231B15] tabular-nums dark:text-[#F5EFE1]">
                +{COIN_REWARDS_CONFIG.trophyUnlockCoins} moedas
              </strong>{' '}
              no cofre ao desbloquear. Toque em uma conquista para celebrar e gerar seu cartão compartilhável.
            </p>
          </div>

          <div className="flex flex-col sm:items-end gap-2.5 shrink-0">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm font-bold text-[#231B15] tabular-nums dark:text-[#F5EFE1]">
                {unlockedCount} / {totalCount} desbloqueados ({collectionPercent}%)
              </p>
              {canShareStreak && streakSummary && (
                <button
                  type="button"
                  onClick={handleShareCurrentStreak}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] shadow-[0_2px_0_#231B15] active:translate-y-[1px] active:shadow-none text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#231B15] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:shadow-[0_2px_0_#080B09]"
                >
                  <Flame className="w-4 h-4 text-[#D63B27] shrink-0 dark:text-[#FF8A7A]" aria-hidden="true" />
                  <span>
                    Compartilhar ofensiva ({streakSummary.currentStreak}d)
                  </span>
                </button>
              )}
            </div>

            <div className="w-full sm:w-64 h-2.5 rounded-full bg-[#F2EBD9] border border-[#231B15]/40 overflow-hidden dark:bg-[#212A25] dark:border-[#8FA396]/50">
              <div
                className="h-full bg-[#145338] transition-all duration-300"
                style={{ width: `${collectionPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* Clean Segmented Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filtrar relíquias"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F2EBD9] border-2 border-[#231B15]/20 dark:bg-[#212A25] dark:border-[#8FA396]/25"
          >
            {(
              [
                ['all', `Todas (${totalCount})`],
                ['unlocked', `Conquistadas (${unlockedCount})`],
                ['locked', `Em progresso (${totalCount - unlockedCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] ${
                  filter === key
                    ? 'bg-[#145338] text-[#FAF5E8] shadow-[0_2px_0_#231B15] dark:shadow-[0_2px_0_#080B09]'
                    : 'text-[#231B15] hover:bg-[#FAF5E8]/80 dark:text-[#F5EFE1] dark:hover:bg-[#2B3630]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredTrophies.length === 0 ? (
          <div className="p-6 rounded-2xl border-2 border-dashed border-[#231B15]/25 bg-[#F2EBD9]/60 text-center text-sm text-[#554238] dark:border-[#8FA396]/35 dark:bg-[#212A25]/60 dark:text-[#C9C0AE]">
            {filter === 'unlocked'
              ? 'Nenhuma relíquia conquistada ainda. Conclua uma sessão de leitura ou avance na trilha para desbloquear a primeira!'
              : 'Você já conquistou todas as relíquias do relicário!'}
          </div>
        ) : (
          <div
            data-testid="trophies-reliquary-grid"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5"
          >
            {filteredTrophies.map((trophy) => {
              const unlockedAt = unlockedMap.get(trophy.id);
              const isUnlocked = Boolean(unlockedAt);
              const theme = getTrophyVisualTheme(trophy);
              const progress = progressByTrophyId?.get(trophy.id) ?? null;

              return (
                <article
                  key={trophy.id}
                  data-testid={`trophy-card-${trophy.id}`}
                  data-unlocked={isUnlocked ? 'true' : 'false'}
                  className={`rounded-2xl border-2 overflow-hidden flex flex-col justify-between transition-transform duration-200 ${
                    isUnlocked
                      ? 'bg-[#FAF5E8] border-[#231B15] shadow-[0_4px_0_#231B15] dark:bg-[#1B221E] dark:border-[#64766B] dark:shadow-[0_4px_0_#080B09]'
                      : 'bg-[#F2EBD9] border-[#231B15]/40 dark:bg-[#212A25] dark:border-[#8FA396]/50'
                  }`}
                >
                  {/* Editorial Reliquary Header Strip */}
                  <div
                    className="px-4 py-2 border-b-2 text-[11px] font-bold flex items-center justify-between gap-2"
                    style={
                      isUnlocked
                        ? {
                            backgroundColor: theme.headerBg,
                            color: theme.headerFg,
                            borderBottomColor: '#231B15',
                          }
                        : {
                            backgroundColor: '#E9DFC9',
                            color: '#4A3B31',
                            borderBottomColor: 'rgba(35, 27, 21, 0.2)',
                          }
                    }
                  >
                    <span className="truncate">
                      {isUnlocked ? 'Relíquia Conquistada' : 'Bloqueada'} · {theme.categoryLabel}
                    </span>
                    {isUnlocked ? (
                      <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                  </div>

                  {/* Card Body */}
                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <TrophyReliquaryEmblem
                        iconKind={trophy.iconKind}
                        unlocked={isUnlocked}
                        accentHex={theme.accentHex}
                        frame={theme.frame}
                        size="md"
                      />

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <h2 className="font-display font-bold text-base sm:text-[17px] text-[#231B15] leading-snug dark:text-[#F5EFE1]">
                          {trophy.title}
                        </h2>
                        <p className="text-xs text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                          {trophy.description}
                        </p>
                      </div>
                    </div>

                    {/* Footer: Unlock date + Share CTA OR Deterministic "Quanto falta" Progress */}
                    {isUnlocked ? (
                      <div className="pt-3 border-t border-[#231B15]/15 flex flex-wrap items-center justify-between gap-2 dark:border-[#8FA396]/25">
                        <p className="text-[11px] font-bold text-[#145338] tabular-nums dark:text-[#62D39A]">
                          {unlockedAt
                            ? `Desbloqueado em ${new Date(unlockedAt).toLocaleDateString('pt-BR')} · +${COIN_REWARDS_CONFIG.trophyUnlockCoins} moedas`
                            : `Conquistada · +${COIN_REWARDS_CONFIG.trophyUnlockCoins} moedas`}
                        </p>

                        {onOpenCelebration && (
                          <button
                            type="button"
                            onClick={() => handleOpenTrophyCelebration(trophy)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#231B15] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
                          >
                            <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Celebrar e compartilhar</span>
                          </button>
                        )}
                      </div>
                    ) : progress ? (
                      <div
                        data-testid={`trophy-progress-${trophy.id}`}
                        className="pt-3 border-t border-[#231B15]/15 space-y-1.5 dark:border-[#8FA396]/25"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                          <span className="text-[#231B15] truncate dark:text-[#F5EFE1]">
                            {progress.remainingLabel}
                          </span>
                          <span className="font-mono text-[#554238] tabular-nums shrink-0 dark:text-[#C9C0AE]">
                            {progress.counterLabel} · +{COIN_REWARDS_CONFIG.trophyUnlockCoins} moedas
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[#FAF5E8] border border-[#231B15]/35 overflow-hidden dark:bg-[#1B221E] dark:border-[#8FA396]/35">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.round(progress.ratio * 100)}%`,
                              backgroundColor: theme.accentHex,
                            }}
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Personal Rewards Section */}
      <section className="collectible-card rounded-2xl p-5 sm:p-8 bg-[#FAF5E8] border-2 border-[#231B15] space-y-6 dark:bg-[#1B221E] dark:border-[#64766B]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b-2 border-[#231B15]/15 dark:border-[#8FA396]/25">
          <div>
            <p className="text-xs font-bold text-[#145338] dark:text-[#62D39A]">
              Mimos Reais Associados às Suas Leituras
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#231B15] mt-1 dark:text-[#F5EFE1]">
              Recompensas Pessoais
            </h2>
          </div>

          <form
            onSubmit={handleAddReward}
            className="flex flex-col sm:flex-row gap-2 w-full md:w-auto"
          >
            <input
              type="text"
              value={newRewardTitle}
              onChange={(e) => setNewRewardTitle(e.target.value)}
              placeholder="Nova recompensa pessoal..."
              className="w-full sm:w-64 min-w-0 min-h-[42px] px-3.5 py-2 rounded-xl border-2 border-[#231B15] bg-white text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C56D9] dark:border-[#64766B] dark:bg-[#232C27]"
            />
            <button
              type="submit"
              className="board-button bg-[#145338] text-[#FAF5E8] px-4 py-2 min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Adicionar</span>
            </button>
          </form>
        </div>

        {personalRewards.length === 0 ? (
          <div className="p-6 rounded-xl border-2 border-dashed border-[#231B15]/30 bg-[#F2EBD9]/60 text-center text-sm text-[#554238] dark:border-[#8FA396]/35 dark:bg-[#212A25]/60 dark:text-[#C9C0AE]">
            Ao cadastrar ou editar um livro na Biblioteca, você pode definir uma recompensa pessoal (como um café especial, um novo livro ou um passeio) que será desbloqueada na conclusão da leitura.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {personalRewards.map((reward) => (
              <div
                key={reward.id}
                className="p-4 rounded-2xl border-2 border-[#231B15] bg-[#F2EBD9] shadow-[0_3px_0_#231B15] flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 dark:border-[#64766B] dark:bg-[#212A25] dark:shadow-[0_3px_0_#080B09]"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl border-2 border-[#231B15] flex items-center justify-center shrink-0 dark:border-[#64766B] ${
                      reward.unlocked ? 'bg-[#F5CE52]' : 'bg-[#FAF5E8] dark:bg-[#1B221E]'
                    }`}
                  >
                    <Gift className="w-5 h-5 text-[#231B15] dark:text-[#F5EFE1]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3
                      className={`font-display font-bold text-base ${
                        reward.claimed
                          ? 'line-through text-[#554238] dark:text-[#C9C0AE]'
                          : 'text-[#231B15] dark:text-[#F5EFE1]'
                      }`}
                    >
                      {reward.title}
                    </h3>
                    <p className="text-xs text-[#554238] mt-0.5 truncate dark:text-[#C9C0AE]">
                      {reward.bookTitle
                        ? `Livro: ${reward.bookTitle}`
                        : 'Recompensa pessoal livre'}
                      {' · '}
                      {reward.unlocked
                        ? reward.claimed
                          ? 'Resgatada'
                          : 'Disponível para resgate'
                        : 'Aguardando conclusão do livro'}
                    </p>
                  </div>
                </div>

                {reward.unlocked ? (
                  <button
                    type="button"
                    onClick={() => onToggleClaimReward(reward.id)}
                    className={`board-button px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer ${
                      reward.claimed
                        ? 'bg-[#FAF5E8] text-[#231B15] dark:bg-[#1B221E] dark:text-[#F5EFE1]'
                        : 'bg-[#145338] text-[#FAF5E8]'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>{reward.claimed ? 'Resgatada' : 'Marcar Resgate'}</span>
                  </button>
                ) : (
                  <span className="text-xs font-bold text-[#554238] shrink-0 flex items-center gap-1 dark:text-[#C9C0AE]">
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Bloqueada</span>
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
