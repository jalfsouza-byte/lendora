export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'lendora_theme_v1';

export const THEME_COLOR_META: Record<ThemeMode, string> = {
  light: '#145338',
  dark: '#121714',
};

export interface LendoraThemeTokenSet {
  canvas: string;
  surface: string;
  surfaceElevated: string;
  surfaceSubtle: string;
  inputBg: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  borderStrong: string;
  shadowColor: string;
  accentForestText: string;
  accentForestBg: string;
  accentForestOnBg: string;
  accentGoldBg: string;
  accentGoldOnBg: string;
  accentGoldText: string;
  accentDangerText: string;
  accentDangerBg: string;
  accentDangerOnBg: string;
  accentCobaltText: string;
  tintSuccessBg: string;
  tintWarningBg: string;
  tintDangerBg: string;
}

/**
 * Curated Lendora Light ("Pergaminho Clássico") and Dark ("Biblioteca Noturna")
 * semantic token palettes. Every text/surface pair is tuned for WCAG AA (>= 4.5:1
 * normal text, >= 3:1 headings/icons/borders/controls).
 */
export const LENDORA_THEME_TOKENS: Record<ThemeMode, LendoraThemeTokenSet> = {
  light: {
    canvas: '#FAF5E8',
    surface: '#F2EBD9',
    surfaceElevated: '#FDF9EF',
    surfaceSubtle: '#EBDCB9',
    inputBg: '#FFFFFF',
    textPrimary: '#231B15',
    textSecondary: '#5C4C40',
    textMuted: '#6B5B4E',
    borderStrong: '#231B15',
    shadowColor: '#231B15',
    accentForestText: '#145338',
    accentForestBg: '#145338',
    accentForestOnBg: '#FAF5E8',
    accentGoldBg: '#F5CE52',
    accentGoldOnBg: '#231B15',
    accentGoldText: '#8A5A00',
    accentDangerText: '#B83220',
    accentDangerBg: '#B83220',
    accentDangerOnBg: '#FAF5E8',
    accentCobaltText: '#1F56D6',
    tintSuccessBg: '#EAF5EE',
    tintWarningBg: '#FFF8E3',
    tintDangerBg: '#FEE2E2',
  },
  dark: {
    canvas: '#121714',
    surface: '#1B221E',
    surfaceElevated: '#232C27',
    surfaceSubtle: '#2B3630',
    inputBg: '#232C27',
    textPrimary: '#F5EFE1',
    textSecondary: '#C9C0AE',
    textMuted: '#B3A997',
    borderStrong: '#64766B',
    shadowColor: '#080B09',
    accentForestText: '#62D39A',
    accentForestBg: '#165E40',
    accentForestOnBg: '#FAF5E8',
    accentGoldBg: '#F5CE52',
    accentGoldOnBg: '#1B140F',
    accentGoldText: '#F7D463',
    accentDangerText: '#FF8A7A',
    accentDangerBg: '#C43523',
    accentDangerOnBg: '#FAF5E8',
    accentCobaltText: '#82B7FF',
    tintSuccessBg: '#163326',
    tintWarningBg: '#312814',
    tintDangerBg: '#381B1B',
  },
};

export function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

export function toggleThemeMode(current: ThemeMode): ThemeMode {
  return current === 'dark' ? 'light' : 'dark';
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getSafeLocalStorage(explicit?: StorageLike | null): StorageLike | null {
  if (explicit !== undefined) return explicit;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Reads persisted theme preference strictly from localStorage (never touches
 * GameSaveData v6 or Firestore).
 */
export function readStoredTheme(storage?: StorageLike | null): ThemeMode | null {
  const target = getSafeLocalStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(THEME_STORAGE_KEY);
    return isValidThemeMode(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function saveThemePreference(
  theme: ThemeMode,
  storage?: StorageLike | null
): boolean {
  const target = getSafeLocalStorage(storage);
  if (!target) return false;
  try {
    target.setItem(THEME_STORAGE_KEY, theme);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves initial theme synchronously from localStorage with safe fallback to
 * 'light' (preserving Lendora's classic parchment look unless the reader opts
 * into Modo Noturno).
 */
export function resolveInitialTheme(options?: {
  storage?: StorageLike | null;
  doc?: Document | null;
}): ThemeMode {
  const stored = readStoredTheme(options?.storage);
  if (stored) return stored;

  const targetDoc =
    options?.doc !== undefined
      ? options.doc
      : typeof document !== 'undefined'
      ? document
      : null;

  if (targetDoc?.documentElement?.classList?.contains('dark')) {
    return 'dark';
  }
  return 'light';
}

/**
 * Applies the selected theme to `<html>` (`.dark` class, `data-theme`,
 * `color-scheme`) and syncs `<meta name="theme-color">`. Safe no-op in SSR.
 */
export function applyThemeToDocument(
  theme: ThemeMode,
  doc?: Document | null
): void {
  const targetDoc =
    doc !== undefined ? doc : typeof document !== 'undefined' ? document : null;
  if (!targetDoc || !targetDoc.documentElement) return;

  const root = targetDoc.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.setAttribute('data-theme', theme);
  if (root.style) {
    root.style.colorScheme = theme;
  }

  const themeMeta = targetDoc.querySelector?.('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', THEME_COLOR_META[theme]);
  }
}

function hexToLinearChannel(hexByte: string): number {
  const srgb = parseInt(hexByte, 16) / 255;
  return srgb <= 0.03928
    ? srgb / 12.92
    : Math.pow((srgb + 0.055) / 1.055, 2.4);
}

export function getRelativeLuminance(hex: string): number {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = hexToLinearChannel(full.slice(0, 2));
  const g = hexToLinearChannel(full.slice(2, 4));
  const b = hexToLinearChannel(full.slice(4, 6));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Computes WCAG 2.1 contrast ratio between two hex colors (range 1..21).
 */
export function computeContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}
