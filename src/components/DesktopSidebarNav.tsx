import React from 'react';
import {
  Grid2x2,
  HandHeart,
  Library,
  Lock,
  RotateCw,
  Store,
  Timer,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  ActiveMission,
  CloudAuthUser,
  CloudSyncStatus,
  PlayerProfile,
  ScreenId,
} from '@/src/types/game';
import { PawnAvatar } from '@/src/components/IllustratedIcons';
import { CloudSyncBadge } from '@/src/components/CloudSyncModals';
import { LendoraLogo } from '@/src/components/LendoraLogo';
import { getReadButtonMeta } from '@/src/components/reading/readingHubHelpers';
import { CoinIcon } from '@/src/components/coins/CoinCollectorVisuals';
import { ThemeToggleButton } from '@/src/components/ThemeToggleButton';
import type { ThemeMode } from '@/src/utils/theme';

interface DesktopSidebarNavProps {
  currentScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  onTapReadCenter: () => void;
  onOpenRoulette: () => void;
  profile: PlayerProfile;
  activeMission: ActiveMission | null;
  formattedTimer: string | null;
  isMissionTimerFinished?: boolean;
  friendsAlertCount?: number;
  clubAlertCount?: number;
  clubNudgeCount?: number;
  challengesAlertCount?: number;
  collectionAlertCount?: number;
  cloudUser?: CloudAuthUser | null;
  cloudStatus?: CloudSyncStatus;
  cloudErrorCode?: string | null;
  coinBalance?: number;
  activeBoost?: boolean;
  freezeStock?: number;
  onOpenCoinShop?: () => void;
  themeMode?: ThemeMode;
  onToggleTheme?: () => void;
}

interface SidebarNavItem {
  id: ScreenId;
  label: string;
  subtitle: string;
  matchScreens: ScreenId[];
  Icon: React.FC<{ className?: string }>;
  badgeCount?: number;
}

export const DesktopSidebarNav: React.FC<DesktopSidebarNavProps> = ({
  currentScreen,
  onNavigate,
  onTapReadCenter,
  onOpenRoulette,
  profile,
  activeMission,
  formattedTimer,
  isMissionTimerFinished = false,
  friendsAlertCount = 0,
  clubAlertCount = 0,
  clubNudgeCount = 0,
  challengesAlertCount = 0,
  collectionAlertCount = 0,
  cloudUser = null,
  cloudStatus = 'signed_out',
  cloudErrorCode = null,
  coinBalance = 0,
  activeBoost = false,
  freezeStock = 0,
  onOpenCoinShop,
  themeMode = 'light',
  onToggleTheme,
}) => {
  const isReadingLocked = Boolean(
    activeMission && activeMission.status === 'running'
  );
  const isReadScreenActive =
    currentScreen === 'board' ||
    currentScreen === 'timer' ||
    currentScreen === 'roulette';

  const readMeta = getReadButtonMeta(
    activeMission,
    formattedTimer,
    isMissionTimerFinished
  );

  // Ordered conceptual hierarchy:
  // 1. Ler (featured CTA above -> Journey board + overlaid reading actions)
  // 2. Estante -> 3. Amigos -> 4. Clubes (Livro em Comum) -> 5. Loja -> 6. Desafios, Coleção
  // Profile is accessed via the mascot avatar button in the top header.
  const navItems: SidebarNavItem[] = [
    {
      id: 'library',
      label: 'Estante',
      subtitle: 'Livros e avaliações',
      matchScreens: ['library'],
      Icon: Library,
    },
    {
      id: 'friends',
      label: 'Amigos',
      subtitle:
        friendsAlertCount > 0
          ? friendsAlertCount === 1
            ? '1 convite pendente'
            : `${friendsAlertCount} convites pendentes`
          : 'Estantes e trilha',
      matchScreens: ['friends'],
      Icon: UserCheck,
      badgeCount: friendsAlertCount,
    },
    {
      id: 'club',
      label: 'Clubes',
      subtitle:
        clubNudgeCount > 0
          ? clubNudgeCount === 1
            ? 'Você recebeu um toque!'
            : `${clubNudgeCount} toques recebidos!`
          : 'Livro em Comum e ranking',
      matchScreens: ['club'],
      Icon: Users,
      badgeCount: clubAlertCount,
    },
    {
      id: 'shop',
      label: 'Loja',
      subtitle: `${coinBalance} moedas disponíveis`,
      matchScreens: ['shop'],
      Icon: Store,
    },
    {
      id: 'challenges',
      label: 'Desafios',
      subtitle: 'Bingo Literário 4×4',
      matchScreens: ['challenges', 'bingo', 'epics'],
      Icon: Grid2x2,
      badgeCount: challengesAlertCount,
    },
    {
      id: 'trophies',
      label: 'Coleção',
      subtitle: 'Troféus e Relíquias',
      matchScreens: ['trophies'],
      Icon: Trophy,
      badgeCount: collectionAlertCount,
    },
  ];

  const primaryCtaColorClass =
    readMeta.tone === 'running' || readMeta.tone === 'ready'
      ? 'bg-[#145338] text-[#FAF5E8]'
      : 'bg-[#F5CE52] text-[#231B15]';

  return (
    <aside
      aria-label="Navegação lateral"
      className="hidden lg:flex lg:flex-col lg:w-64 xl:w-[272px] shrink-0 sticky top-0 h-screen bg-[#F2EBD9] border-r-2 border-[#231B15] z-30 dark:bg-[#212A25] dark:border-[#64766B]"
    >
      {/* Brand Header + Top Mascot Avatar Profile Trigger */}
      <div className="px-4 pt-3.5 pb-3.5 border-b-2 border-[#231B15]/15 bg-[#FAF5E8] space-y-2.5 dark:border-[#8FA396]/25 dark:bg-[#1B221E]">
        <button
          type="button"
          onClick={onTapReadCenter}
          aria-label="Lendora — Leitura e Expedição"
          className="w-full text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] rounded-lg block"
        >
          <LendoraLogo
            size="md"
            className="w-full justify-center"
            imgClassName="w-full h-auto max-h-20"
          />
          <p className="text-[11px] font-bold text-[#145338] tracking-wide text-center -mt-1.5 dark:text-[#62D39A]">
            Leitura e Expedição
          </p>
        </button>

        <button
          type="button"
          data-testid="sidebar-profile-avatar-button"
          onClick={() => onNavigate('profile')}
          disabled={isReadingLocked}
          aria-current={currentScreen === 'profile' ? 'page' : undefined}
          aria-label={`Perfil e configurações de ${profile.name}`}
          title={
            isReadingLocked
              ? 'Modo Leitura ativo — pause a sessão para abrir o perfil'
              : `Abrir Perfil e Configurações (${profile.name})`
          }
          className={`w-full board-button p-2 rounded-xl bg-[#F2EBD9] hover:bg-[#FAF5E8] flex items-center gap-2.5 text-left cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:bg-[#212A25] dark:hover:bg-[#2B3630] ${
            currentScreen === 'profile'
              ? 'ring-2 ring-[#145338] ring-offset-1 ring-offset-[#FAF5E8] dark:ring-offset-[#121714]'
              : ''
          }`}
        >
          <PawnAvatar pawnId={profile.pawnId} size="sm" isCurrentUser={true} />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#231B15] truncate leading-tight dark:text-[#F5EFE1]">
              {profile.name}
            </p>
            {cloudUser?.email && (
              <p className="text-[10.5px] text-[#5C4C40] truncate leading-tight mt-0.5 dark:text-[#C9C0AE]">
                {cloudUser.email}
              </p>
            )}
            <div className="mt-1">
              <CloudSyncBadge
                status={cloudStatus}
                errorCode={cloudErrorCode}
                compact
              />
            </div>
          </div>
        </button>
      </div>

      {/* #1 Primary Reading Hub Action ("Ler") */}
      <div className="px-4 py-4 border-b-2 border-[#231B15]/15 space-y-2.5 dark:border-[#8FA396]/25">
        <button
          type="button"
          onClick={onTapReadCenter}
          aria-current={isReadScreenActive ? 'page' : undefined}
          aria-label={readMeta.ariaLabel}
          className={`w-full board-button px-4 py-3 min-h-[54px] rounded-xl text-left flex items-center gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#145338] ${primaryCtaColorClass} ${
            isReadScreenActive
              ? 'ring-2 ring-[#145338] ring-offset-2 ring-offset-[#F2EBD9] dark:ring-offset-[#121714]'
              : ''
          }`}
        >
          <div
            className={`w-9 h-9 rounded-xl border-2 border-[#231B15] flex items-center justify-center shrink-0 dark:border-[#64766B] ${
              readMeta.tone === 'running' || readMeta.tone === 'ready'
                ? 'bg-[#F5CE52] text-[#231B15]'
                : 'bg-[#FAF5E8] text-[#231B15] dark:bg-[#1B221E] dark:text-[#F5EFE1]'
            }`}
          >
            <Timer className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-display font-bold text-base leading-tight truncate">
              {readMeta.desktopTitle}
            </p>
            <p className="text-[11px] font-semibold opacity-90 truncate tabular-nums">
              {readMeta.desktopSubtitle}
            </p>
          </div>
        </button>

        {!activeMission && (
          <button
            type="button"
            onClick={onOpenRoulette}
            className="w-full board-button px-3 py-2 min-h-[40px] rounded-xl bg-[#FAF5E8] hover:bg-[#F5CE52]/35 text-[#231B15] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer dark:bg-[#1B221E] dark:text-[#F5EFE1]"
          >
            <RotateCw className="w-3.5 h-3.5 text-[#D63B27] dark:text-[#FF8A7A]" />
            <span>Girar Roleta de Missões</span>
          </button>
        )}
      </div>

      {/* Ordered Navigation Links */}
      <nav
        aria-label="Seções do aplicativo"
        className="flex-1 overflow-y-auto px-4 py-4 space-y-2"
      >
        {navItems.map((item) => {
          const isActive = item.matchScreens.includes(currentScreen);
          const isLockedItem = isReadingLocked && item.id !== 'board';
          const NavIcon = item.Icon;

          const hasActiveClubNudge = item.id === 'club' && clubNudgeCount > 0;

          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              aria-disabled={isLockedItem}
              aria-label={
                hasActiveClubNudge
                  ? `${item.label} (${clubNudgeCount} ${
                      clubNudgeCount === 1 ? 'toque recebido' : 'toques recebidos'
                    })`
                  : undefined
              }
              onClick={() => onNavigate(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[48px] rounded-xl border-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] ${
                isLockedItem
                  ? 'opacity-50 border-transparent text-[#5C4C40] cursor-not-allowed dark:text-[#C9C0AE]'
                  : isActive
                  ? 'bg-[#145338] text-[#FAF5E8] border-[#231B15] shadow-[0_3px_0_#231B15] cursor-pointer dark:border-[#64766B] dark:shadow-[0_3px_0_#080B09]'
                  : hasActiveClubNudge
                  ? 'bg-[#FAF5E8] text-[#231B15] border-[#231B15] shadow-[0_2px_0_#231B15] hover:bg-[#FFF8E3] cursor-pointer dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]'
                  : 'bg-transparent text-[#231B15] border-transparent hover:bg-[#FAF5E8] hover:border-[#231B15] cursor-pointer dark:text-[#F5EFE1] dark:hover:bg-[#2B3630]'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                  isActive
                    ? 'bg-[#F5CE52] text-[#231B15] border-[#231B15] dark:border-[#231B15]'
                    : hasActiveClubNudge
                    ? 'bg-[#F5CE52] text-[#231B15] border-[#231B15] dark:border-[#231B15]'
                    : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15]/25 dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:border-[#8FA396]/35'
                }`}
              >
                <NavIcon className="w-4 h-4" />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold leading-tight truncate">
                  {item.label}
                </p>
                <p
                  className={`text-[11px] leading-tight truncate mt-0.5 ${
                    isActive
                      ? hasActiveClubNudge
                        ? 'text-[#F5CE52] font-bold'
                        : 'text-[#FAF5E8]/85'
                      : hasActiveClubNudge
                      ? 'text-[#145338] font-bold dark:text-[#62D39A]'
                      : 'text-[#5C4C40] dark:text-[#C9C0AE]'
                  }`}
                >
                  {item.subtitle}
                </p>
              </div>

              {isLockedItem ? (
                <Lock className="w-3.5 h-3.5 shrink-0 opacity-70" />
              ) : hasActiveClubNudge ? (
                <span
                  data-testid="desktop-club-nudge-badge"
                  className="min-w-[24px] h-6 px-1.5 rounded-full font-mono text-[10px] font-extrabold inline-flex items-center justify-center gap-0.5 shrink-0 tabular-nums bg-[#F5CE52] text-[#231B15] border-2 border-[#231B15] dark:border-[#231B15]"
                >
                  <HandHeart className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{clubAlertCount > 9 ? '9+' : clubAlertCount}</span>
                </span>
              ) : (
                item.badgeCount !== undefined &&
                item.badgeCount > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full font-mono text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums bg-[#D63B27] text-[#FAF5E8] border border-[#231B15] dark:border-[#64766B]">
                    {item.badgeCount > 9 ? '9+' : item.badgeCount}
                  </span>
                )
              )}
            </button>
          );
        })}
      </nav>

      {/* Coin Shop & Appearance Footer */}
      {(onOpenCoinShop || onToggleTheme) && (
        <div className="p-4 border-t-2 border-[#231B15]/15 dark:border-[#64766B]/40 bg-[#F2EBD9] dark:bg-[#1B221E] space-y-2">
          {onOpenCoinShop && (
            <button
              type="button"
              data-testid="sidebar-coin-button"
              onClick={onOpenCoinShop}
              disabled={isReadingLocked}
              className="w-full board-button px-3 py-2 min-h-[42px] rounded-xl bg-[#FAF5E8] dark:bg-[#232C27] hover:bg-[#F5CE52]/35 dark:hover:bg-[#2B3630] text-[#231B15] dark:text-[#F5EFE1] flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <CoinIcon className="w-4 h-4 shrink-0" />
                <span className="text-xs font-bold truncate">Loja de Moedas</span>
              </span>
              <span className="font-mono text-xs font-extrabold text-[#145338] dark:text-[#62D39A] tabular-nums shrink-0">
                {coinBalance}
                {activeBoost ? ' · +1' : freezeStock > 0 ? ` · ${freezeStock}❄` : ''}
              </span>
            </button>
          )}
          {onToggleTheme && (
            <ThemeToggleButton
              theme={themeMode}
              onToggle={onToggleTheme}
              variant="compact-row"
              testId="sidebar-theme-toggle"
            />
          )}
        </div>
      )}
    </aside>
  );
};
