import React from 'react';
import { HandHeart, Lock } from 'lucide-react';
import { getMissionStatusLabel } from '@/src/engine/gameEngine';
import type {
  ActiveMission,
  CloudSyncStatus,
  PlayerProfile,
  ScreenId,
} from '@/src/types/game';
import { PawnAvatar } from '@/src/components/IllustratedIcons';
import { CloudSyncBadge } from '@/src/components/CloudSyncModals';
import { LendoraLogo } from '@/src/components/LendoraLogo';
import { CoinIcon } from '@/src/components/coins/CoinCollectorVisuals';
import { ThemeToggleButton } from '@/src/components/ThemeToggleButton';
import type { ThemeMode } from '@/src/utils/theme';

interface TopNavProps {
  currentScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  onTapReadCenter: () => void;
  activeMission: ActiveMission | null;
  formattedTimer: string | null;
  isMissionTimerFinished?: boolean;
  profile: PlayerProfile;
  clubNudgeCount?: number;
  cloudStatus?: CloudSyncStatus;
  cloudErrorCode?: string | null;
  coinBalance?: number;
  onOpenCoinShop?: () => void;
  themeMode?: ThemeMode;
  onToggleTheme?: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  currentScreen,
  onNavigate,
  onTapReadCenter,
  activeMission,
  formattedTimer,
  isMissionTimerFinished = false,
  profile,
  clubNudgeCount = 0,
  cloudStatus = 'signed_out',
  cloudErrorCode = null,
  coinBalance = 0,
  onOpenCoinShop,
  themeMode = 'light',
  onToggleTheme,
}) => {
  const isReadingLocked = Boolean(
    activeMission && activeMission.status === 'running'
  );

  const statusLabel = activeMission
    ? getMissionStatusLabel(activeMission, isMissionTimerFinished)
    : null;

  return (
    <header className="lg:hidden sticky top-0 z-40 w-full h-[62px] sm:h-[66px] bg-[#FAF5E8] border-b-2 border-[#231B15] shadow-[0_3px_0_rgba(35,27,21,0.12)] dark:bg-[#1B221E] dark:border-[#64766B]">
      {/* Mobile / Tablet Compact Top Bar (< 1024px) */}
      <div className="flex max-w-xl mx-auto px-3 sm:px-5 h-full items-center justify-between gap-2">
        <button
          type="button"
          onClick={onTapReadCenter}
          aria-label="Lendora — Ir para Leitura e Jornada"
          className="inline-flex items-center min-w-0 shrink hover:opacity-90 transition-opacity cursor-pointer -ml-1 py-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338]"
        >
          <LendoraLogo
            size="sm"
            imgClassName="h-11 sm:h-14 w-auto max-w-[126px] sm:max-w-[190px] object-contain"
          />
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!activeMission &&
            !isReadingLocked &&
            clubNudgeCount > 0 &&
            currentScreen !== 'club' && (
              <button
                type="button"
                data-testid="topnav-club-nudge-button"
                onClick={() => onNavigate('club')}
                aria-label={
                  clubNudgeCount === 1
                    ? 'Abrir Clube — você recebeu 1 toque de leitura'
                    : `Abrir Clube — você recebeu ${clubNudgeCount} toques de leitura`
                }
                className="min-h-[36px] px-2 sm:px-2.5 py-1 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] shadow-[0_2px_0_#231B15] active:translate-y-0.5 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#231B15] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:shadow-[0_2px_0_#080B09]"
              >
                <HandHeart className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="tabular-nums hidden sm:inline">
                  {clubNudgeCount === 1 ? 'Toque' : `Toques (${clubNudgeCount})`}
                </span>
                <span className="tabular-nums sm:hidden">{clubNudgeCount}</span>
              </button>
            )}

          {!activeMission && !isReadingLocked && onOpenCoinShop && (
            <button
              type="button"
              data-testid="topnav-coin-button"
              onClick={onOpenCoinShop}
              aria-label={`Abrir loja de moedas — saldo atual: ${coinBalance} moedas`}
              title={`Loja de moedas (${coinBalance})`}
              className="min-h-[36px] px-2 sm:px-2.5 py-1 rounded-xl border-2 border-[#231B15] bg-[#F2EBD9] hover:bg-[#F5CE52]/45 text-[#231B15] shadow-[0_2px_0_#231B15] active:translate-y-0.5 text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap tabular-nums transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#64766B] dark:bg-[#212A25] dark:text-[#F5EFE1] dark:shadow-[0_2px_0_#080B09]"
            >
              <CoinIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>{coinBalance}</span>
            </button>
          )}

          {!activeMission && !isReadingLocked && onToggleTheme && (
            <ThemeToggleButton
              theme={themeMode}
              onToggle={onToggleTheme}
              variant="icon"
              testId="topnav-theme-toggle"
            />
          )}

          {!activeMission && cloudStatus !== 'signed_out' && (
            <CloudSyncBadge
              status={cloudStatus}
              errorCode={cloudErrorCode}
              iconOnly
              onClick={() => onNavigate('profile')}
            />
          )}

          {activeMission && (
            <button
              type="button"
              onClick={onTapReadCenter}
              className={`board-button px-2 sm:px-2.5 py-1.5 min-h-[36px] rounded-xl text-[11px] font-bold whitespace-nowrap tabular-nums cursor-pointer ${
                statusLabel === 'Concluída'
                  ? 'bg-[#145338] text-[#FAF5E8]'
                  : statusLabel === 'Pausada'
                  ? 'bg-[#F5CE52] text-[#231B15]'
                  : 'bg-[#145338] text-[#FAF5E8]'
              }`}
            >
              {statusLabel === 'Em andamento' ? 'Lendo' : statusLabel} ·{' '}
              {formattedTimer ?? '00:00'}
            </button>
          )}

          <button
            type="button"
            data-testid="topnav-profile-avatar-button"
            aria-current={currentScreen === 'profile' ? 'page' : undefined}
            aria-disabled={isReadingLocked}
            onClick={() => onNavigate('profile')}
            aria-label={`Perfil e configurações de ${profile.name}`}
            title={
              isReadingLocked
                ? 'Modo Leitura ativo — pause a sessão para abrir o perfil'
                : `Perfil de ${profile.name}`
            }
            className={`relative min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-xl flex items-center justify-center shrink-0 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] ${
              isReadingLocked
                ? 'opacity-50 cursor-not-allowed'
                : currentScreen === 'profile'
                ? 'ring-2 ring-[#145338] ring-offset-2 ring-offset-[#FAF5E8] cursor-pointer dark:ring-offset-[#121714]'
                : 'cursor-pointer active:scale-95'
            }`}
          >
            <PawnAvatar pawnId={profile.pawnId} size="sm" isCurrentUser={true} />
            {isReadingLocked && (
              <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#231B15] text-[#FAF5E8] flex items-center justify-center">
                <Lock className="w-2.5 h-2.5" />
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
