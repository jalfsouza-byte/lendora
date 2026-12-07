import React from 'react';
import { Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '@/src/utils/theme';

interface ThemeToggleButtonProps {
  theme: ThemeMode;
  onToggle: () => void;
  onSelectTheme?: (theme: ThemeMode) => void;
  variant?: 'icon' | 'compact-row' | 'segmented';
  className?: string;
  testId?: string;
}

/**
 * Accessible Light / Dark ("Modo Noturno") theme switcher.
 * Strictly client-local (localStorage) — never mutates GameSaveData v6 or Firestore.
 */
export const ThemeToggleButton: React.FC<ThemeToggleButtonProps> = ({
  theme,
  onToggle,
  onSelectTheme,
  variant = 'icon',
  className = '',
  testId = 'theme-toggle-button',
}) => {
  const isDark = theme === 'dark';

  if (variant === 'segmented') {
    const handlePick = (next: ThemeMode) => {
      if (next === theme) return;
      if (onSelectTheme) {
        onSelectTheme(next);
      } else {
        onToggle();
      }
    };

    return (
      <div
        role="group"
        aria-label="Escolha o tema de aparência"
        data-testid={testId}
        className={`inline-grid grid-cols-2 gap-1 p-1 rounded-xl border-2 border-[#231B15] dark:border-[#64766B] bg-[#FAF5E8] dark:bg-[#121714] ${className}`}
      >
        <button
          type="button"
          data-testid={`${testId}-light`}
          aria-pressed={!isDark}
          onClick={() => handlePick('light')}
          className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:focus-visible:ring-[#62D39A] ${
            !isDark
              ? 'bg-[#F5CE52] text-[#231B15] border border-[#231B15]'
              : 'text-[#C9C0AE] hover:text-[#F5EFE1] hover:bg-[#1B221E] border border-transparent'
          }`}
        >
          <Sun className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Claro</span>
        </button>

        <button
          type="button"
          data-testid={`${testId}-dark`}
          aria-pressed={isDark}
          onClick={() => handlePick('dark')}
          className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:focus-visible:ring-[#62D39A] ${
            isDark
              ? 'bg-[#165E40] text-[#FAF5E8] border border-[#62D39A]/60'
              : 'text-[#5C4C40] hover:text-[#231B15] hover:bg-[#F2EBD9] border border-transparent'
          }`}
        >
          <Moon className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Noturno</span>
        </button>
      </div>
    );
  }

  if (variant === 'compact-row') {
    return (
      <button
        type="button"
        data-testid={testId}
        onClick={onToggle}
        aria-pressed={isDark}
        aria-label={
          isDark ? 'Alternar para Modo Claro' : 'Alternar para Modo Noturno'
        }
        className={`w-full min-h-[40px] px-3 py-2 rounded-xl border-2 border-[#231B15]/30 dark:border-[#64766B] bg-[#FAF5E8] dark:bg-[#232C27] hover:bg-[#F5CE52]/35 dark:hover:bg-[#2B3630] text-[#231B15] dark:text-[#F5EFE1] flex items-center justify-between gap-2 text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:focus-visible:ring-[#62D39A] ${className}`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          {isDark ? (
            <Sun className="w-4 h-4 text-[#F5CE52] shrink-0" aria-hidden="true" />
          ) : (
            <Moon className="w-4 h-4 text-[#145338] shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">
            {isDark ? 'Modo Noturno' : 'Modo Claro'}
          </span>
        </span>
        <span className="text-[11px] font-extrabold text-[#145338] dark:text-[#62D39A] whitespace-nowrap shrink-0">
          {isDark ? 'Usar claro' : 'Ativar'}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onToggle}
      aria-pressed={isDark}
      aria-label={
        isDark ? 'Alternar para Modo Claro' : 'Alternar para Modo Noturno'
      }
      title={isDark ? 'Modo Claro' : 'Modo Noturno'}
      className={`min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] rounded-xl border-2 border-[#231B15] dark:border-[#64766B] bg-[#F2EBD9] dark:bg-[#232C27] hover:bg-[#F5CE52]/45 dark:hover:bg-[#2B3630] text-[#231B15] dark:text-[#F5CE52] shadow-[0_2px_0_#231B15] dark:shadow-[0_2px_0_#080B09] active:translate-y-0.5 flex items-center justify-center shrink-0 cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:focus-visible:ring-[#62D39A] ${className}`}
    >
      {isDark ? (
        <Sun className="w-4 h-4 shrink-0" aria-hidden="true" />
      ) : (
        <Moon className="w-4 h-4 shrink-0" aria-hidden="true" />
      )}
    </button>
  );
};
