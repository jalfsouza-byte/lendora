import React from 'react';
import { Library, Store, Timer, UserCheck, Users } from 'lucide-react';
import type { ActiveMission, ScreenId } from '@/src/types/game';
import { getReadButtonMeta } from '@/src/components/reading/readingHubHelpers';

interface MobileBottomNavProps {
  currentScreen: ScreenId;
  activeMission: ActiveMission | null;
  formattedTimer: string | null;
  isMissionTimerFinished?: boolean;
  onNavigate: (screen: ScreenId) => void;
  onTapReadCenter: () => void;
  friendsAlertCount?: number;
  clubAlertCount?: number;
  clubNudgeCount?: number;
  challengesAlertCount?: number;
  collectionAlertCount?: number;
}

interface SideTabDef {
  id: 'library' | 'friends' | 'club' | 'shop';
  label: string;
  matchScreens: ScreenId[];
  Icon: React.FC<{ className?: string }>;
  badgeCount?: number;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentScreen,
  activeMission,
  formattedTimer,
  isMissionTimerFinished = false,
  onNavigate,
  onTapReadCenter,
  friendsAlertCount = 0,
  clubAlertCount = 0,
  clubNudgeCount = 0,
  challengesAlertCount: _challengesAlertCount = 0,
  collectionAlertCount: _collectionAlertCount = 0,
}) => {
  const isReadActive =
    currentScreen === 'board' ||
    currentScreen === 'timer' ||
    currentScreen === 'roulette';
  const readMeta = getReadButtonMeta(
    activeMission,
    formattedTimer,
    isMissionTimerFinished
  );

  // Balanced 5-slot mobile bar: Estante | Amigos | [Ler] | Clubes | Loja
  // Profile stays accessible via the top mascot avatar button.
  const leftTabs: SideTabDef[] = [
    {
      id: 'library',
      label: 'Estante',
      matchScreens: ['library'],
      Icon: Library,
    },
    {
      id: 'friends',
      label: 'Amigos',
      matchScreens: ['friends'],
      Icon: UserCheck,
      badgeCount: friendsAlertCount,
    },
  ];

  const rightTabs: SideTabDef[] = [
    {
      id: 'club',
      label: 'Clubes',
      matchScreens: ['club'],
      Icon: Users,
      badgeCount: clubAlertCount,
    },
    {
      id: 'shop',
      label: 'Loja',
      matchScreens: ['shop'],
      Icon: Store,
    },
  ];

  const readButtonColorClass =
    readMeta.tone === 'running' || readMeta.tone === 'ready'
      ? 'bg-[#145338] text-[#FAF5E8]'
      : 'bg-[#F5CE52] text-[#231B15]';

  const renderSideTab = (tab: SideTabDef) => {
    const isActive = tab.matchScreens.includes(currentScreen);
    const hasActiveClubNudge = tab.id === 'club' && clubNudgeCount > 0;
    const TabIcon = tab.Icon;

    return (
      <button
        key={tab.id}
        type="button"
        data-testid={`mobile-nav-${tab.id}`}
        onClick={() => onNavigate(tab.id)}
        aria-current={isActive ? 'page' : undefined}
        aria-label={
          hasActiveClubNudge
            ? `${tab.label} (${clubNudgeCount} ${
                clubNudgeCount === 1 ? 'toque recebido' : 'toques recebidos'
              })`
            : tab.id === 'friends' && tab.badgeCount && tab.badgeCount > 0
            ? `${tab.label} (${tab.badgeCount} ${
                tab.badgeCount === 1 ? 'convite pendente' : 'convites pendentes'
              })`
            : tab.badgeCount && tab.badgeCount > 0
            ? `${tab.label} (${tab.badgeCount} novidade${
                tab.badgeCount > 1 ? 's' : ''
              })`
            : tab.label
        }
        className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[52px] min-w-0 px-1 py-1.5 rounded-xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] ${
          isActive
            ? 'text-[#145338] dark:text-[#62D39A]'
            : hasActiveClubNudge
            ? 'text-[#231B15] dark:text-[#F5EFE1]'
            : 'text-[#5C4C40] hover:text-[#231B15] dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]'
        }`}
      >
        <div
          className={`relative w-8 h-7 rounded-lg flex items-center justify-center transition-colors ${
            isActive
              ? 'bg-[#145338]/12 border border-[#145338]/40 dark:border-[#62D39A]/40'
              : hasActiveClubNudge
              ? 'bg-[#F5CE52]/40 border border-[#231B15]/40 dark:border-[#8FA396]/50'
              : 'bg-transparent'
          }`}
        >
          <TabIcon className="w-[18px] h-[18px]" aria-hidden="true" />
          {tab.badgeCount !== undefined && tab.badgeCount > 0 && (
            <span
              data-testid={
                hasActiveClubNudge
                  ? 'mobile-club-nudge-badge'
                  : tab.id === 'friends'
                  ? 'mobile-friends-badge'
                  : undefined
              }
              className={`absolute -top-1 -right-1.5 min-w-[16px] h-4 px-1 rounded-full border border-[#231B15] font-mono text-[9px] font-extrabold flex items-center justify-center leading-none tabular-nums dark:border-[#64766B] ${
                hasActiveClubNudge
                  ? 'bg-[#F5CE52] text-[#231B15] shadow-[0_1px_0_#231B15] dark:shadow-[0_1px_0_#080B09]'
                  : 'bg-[#D63B27] text-[#FAF5E8]'
              }`}
              aria-hidden="true"
            >
              {tab.badgeCount > 9 ? '9+' : tab.badgeCount}
            </span>
          )}
        </div>
        <span
          className={`text-[10.5px] leading-none whitespace-nowrap truncate max-w-full ${
            isActive || hasActiveClubNudge ? 'font-bold text-[#231B15] dark:text-[#F5EFE1]' : 'font-semibold'
          }`}
        >
          {tab.label}
        </span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Navegação principal"
      data-testid="mobile-bottom-nav"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FAF5E8] border-t-2 border-[#231B15] shadow-[0_-4px_14px_rgba(35,27,21,0.12)] pb-safe dark:bg-[#1B221E] dark:border-[#64766B]"
    >
      <div className="max-w-md mx-auto grid grid-cols-5 items-end gap-1 px-1.5 sm:px-2.5 pt-1 pb-1">
        {leftTabs.map(renderSideTab)}

        {/* Central Featured "Ler" Action Button (opens Journey Board + Overlaid Reading Actions) */}
        <div className="flex flex-col items-center justify-end min-w-0">
          <button
            type="button"
            data-testid="mobile-nav-read-center"
            onClick={onTapReadCenter}
            aria-current={isReadActive ? 'page' : undefined}
            aria-label={readMeta.ariaLabel}
            className={`relative -mt-3.5 flex flex-col items-center justify-center gap-0.5 w-full max-w-[82px] min-h-[54px] px-1.5 py-1.5 rounded-2xl border-2 border-[#231B15] shadow-[0_3px_0_#231B15] active:translate-y-0.5 active:shadow-[0_1px_0_#231B15] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#145338] dark:border-[#64766B] dark:shadow-[0_3px_0_#080B09] ${readButtonColorClass} ${
              isReadActive ? 'ring-2 ring-[#145338] ring-offset-1 ring-offset-[#FAF5E8] dark:ring-offset-[#121714]' : ''
            }`}
          >
            <Timer className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            <span className="text-[10.5px] font-bold leading-none whitespace-nowrap">
              {readMeta.shortLabel}
            </span>
            {activeMission && (
              <span
                className="absolute -top-1.5 -right-1 px-1 py-0.5 rounded-md bg-[#231B15] text-[#F5CE52] font-mono text-[8.5px] font-bold leading-none tabular-nums border border-[#FAF5E8] dark:border-[#1B221E]"
                aria-hidden="true"
              >
                {activeMission.status === 'ready'
                  ? 'Pronta'
                  : formattedTimer
                  ? formattedTimer.slice(0, 5)
                  : 'Ativa'}
              </span>
            )}
          </button>
        </div>

        {rightTabs.map(renderSideTab)}
      </div>
    </nav>
  );
};
