import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createDefaultSaveData } from '@/src/engine/gameEngine';
import { createDefaultCoinWallet } from '@/src/engine/coinEconomy';
import {
  applyThemeToDocument,
  computeContrastRatio,
  LENDORA_THEME_TOKENS,
  readStoredTheme,
  resolveInitialTheme,
  saveThemePreference,
  THEME_COLOR_META,
  THEME_STORAGE_KEY,
  toggleThemeMode,
} from '@/src/utils/theme';
import { ThemeToggleButton } from '@/src/components/ThemeToggleButton';
import { LendoraLogo } from '@/src/components/LendoraLogo';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    size() {
      return map.size;
    },
  };
}

function createMockDocument() {
  const classSet = new Set<string>();
  const attrs = new Map<string, string>();
  const metaAttrs = new Map<string, string>([['content', '#145338']]);
  const style: { colorScheme: string } = { colorScheme: '' };

  const doc = {
    documentElement: {
      classList: {
        add: (cls: string) => classSet.add(cls),
        remove: (cls: string) => classSet.delete(cls),
        contains: (cls: string) => classSet.has(cls),
      },
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      getAttribute: (k: string) => attrs.get(k) ?? null,
      style,
    },
    querySelector: (selector: string) => {
      if (selector === 'meta[name="theme-color"]') {
        return {
          setAttribute: (k: string, v: string) => metaAttrs.set(k, v),
          getAttribute: (k: string) => metaAttrs.get(k) ?? null,
        };
      }
      return null;
    },
  } as unknown as Document;

  return { doc, classSet, attrs, metaAttrs, style };
}

describe('Modo Noturno — accessible tokens, localStorage persistence, media integrity & v6 preservation', () => {
  it('toggles theme mode, persists strictly in localStorage, and syncs html class/data-theme/meta theme-color without touching saveData', () => {
    const storage = createMemoryStorage();
    const { doc, classSet, attrs, metaAttrs, style } = createMockDocument();

    // Default initial theme is 'light' when nothing is stored
    assert.equal(readStoredTheme(storage), null);
    assert.equal(resolveInitialTheme({ storage, doc }), 'light');

    // Toggle light -> dark
    const darkTheme = toggleThemeMode('light');
    assert.equal(darkTheme, 'dark');
    assert.equal(saveThemePreference(darkTheme, storage), true);
    applyThemeToDocument(darkTheme, doc);

    assert.equal(storage.getItem(THEME_STORAGE_KEY), 'dark');
    assert.equal(readStoredTheme(storage), 'dark');
    assert.equal(resolveInitialTheme({ storage, doc }), 'dark');
    assert.equal(classSet.has('dark'), true);
    assert.equal(attrs.get('data-theme'), 'dark');
    assert.equal(style.colorScheme, 'dark');
    assert.equal(metaAttrs.get('content'), THEME_COLOR_META.dark);

    // Toggle dark -> light
    const lightTheme = toggleThemeMode(darkTheme);
    assert.equal(lightTheme, 'light');
    saveThemePreference(lightTheme, storage);
    applyThemeToDocument(lightTheme, doc);

    assert.equal(readStoredTheme(storage), 'light');
    assert.equal(classSet.has('dark'), false);
    assert.equal(attrs.get('data-theme'), 'light');
    assert.equal(style.colorScheme, 'light');
    assert.equal(metaAttrs.get('content'), THEME_COLOR_META.light);

    // Safe SSR no-op when doc or storage is null
    assert.equal(readStoredTheme(null), null);
    assert.equal(saveThemePreference('dark', null), false);
    applyThemeToDocument('dark', null);
  });

  it('satisfies WCAG AA contrast (>= 4.5:1 normal text, >= 3:1 large text/icons/borders/controls) across light and dark semantic tokens', () => {
    for (const mode of ['light', 'dark'] as const) {
      const t = LENDORA_THEME_TOKENS[mode];

      // Normal text on canvas, primary surface, elevated surface, and input background (>= 4.5:1)
      assert.ok(
        computeContrastRatio(t.textPrimary, t.canvas) >= 4.5,
        `${mode}: textPrimary on canvas must be >= 4.5:1`
      );
      assert.ok(
        computeContrastRatio(t.textPrimary, t.surface) >= 4.5,
        `${mode}: textPrimary on surface must be >= 4.5:1`
      );
      assert.ok(
        computeContrastRatio(t.textPrimary, t.surfaceElevated) >= 4.5,
        `${mode}: textPrimary on surfaceElevated must be >= 4.5:1`
      );
      assert.ok(
        computeContrastRatio(t.textPrimary, t.inputBg) >= 4.5,
        `${mode}: textPrimary on inputBg must be >= 4.5:1`
      );
      assert.ok(
        computeContrastRatio(t.textSecondary, t.canvas) >= 4.5,
        `${mode}: textSecondary on canvas must be >= 4.5:1`
      );
      assert.ok(
        computeContrastRatio(t.textSecondary, t.surface) >= 4.5,
        `${mode}: textSecondary on surface must be >= 4.5:1`
      );
      assert.ok(
        computeContrastRatio(t.textMuted, t.surface) >= 4.5,
        `${mode}: textMuted on surface must be >= 4.5:1`
      );

      // Status & semantic accents on surface (>= 4.5:1)
      assert.ok(
        computeContrastRatio(t.accentForestText, t.surface) >= 4.5,
        `${mode}: accentForestText on surface must be >= 4.5:1`
      );
      assert.ok(
        computeContrastRatio(t.accentDangerText, t.surface) >= 4.5,
        `${mode}: accentDangerText on surface must be >= 4.5:1`
      );
      assert.ok(
        computeContrastRatio(t.accentCobaltText, t.surface) >= 4.5,
        `${mode}: accentCobaltText on surface must be >= 4.5:1`
      );
      assert.ok(
        computeContrastRatio(t.accentGoldText, t.surface) >= 4.5,
        `${mode}: accentGoldText on surface must be >= 4.5:1`
      );

      // Solid CTA button text pairs (>= 4.5:1)
      assert.ok(
        computeContrastRatio(t.accentGoldOnBg, t.accentGoldBg) >= 4.5,
        `${mode}: gold CTA text contrast must be >= 4.5:1`
      );
      assert.ok(
        computeContrastRatio(t.accentForestOnBg, t.accentForestBg) >= 4.5,
        `${mode}: forest CTA text contrast must be >= 4.5:1`
      );
      assert.ok(
        computeContrastRatio(t.accentDangerOnBg, t.accentDangerBg) >= 4.5,
        `${mode}: danger CTA text contrast must be >= 4.5:1`
      );

      // Status tinted banners (>= 4.5:1)
      assert.ok(
        computeContrastRatio(t.textPrimary, t.tintSuccessBg) >= 4.5,
        `${mode}: textPrimary on tintSuccessBg must be >= 4.5:1`
      );
      assert.ok(
        computeContrastRatio(t.textPrimary, t.tintWarningBg) >= 4.5,
        `${mode}: textPrimary on tintWarningBg must be >= 4.5:1`
      );
      assert.ok(
        computeContrastRatio(t.textPrimary, t.tintDangerBg) >= 4.5,
        `${mode}: textPrimary on tintDangerBg must be >= 4.5:1`
      );

      // Structural borders / control boundaries (>= 3:1)
      assert.ok(
        computeContrastRatio(t.borderStrong, t.canvas) >= 3.0,
        `${mode}: borderStrong on canvas must be >= 3:1`
      );
      assert.ok(
        computeContrastRatio(t.borderStrong, t.surface) >= 3.0,
        `${mode}: borderStrong on surface must be >= 3:1`
      );
    }
  });

  it('declares @custom-variant dark, semantic CSS variables, pre-paint boot script, and zero image/!important inversion hacks', () => {
    const css = readProjectFile('src/index.css');
    assert.match(css, /@custom-variant dark \(&:where\(\.dark, \.dark \*\)\);/);
    assert.match(css, /:root\.dark\s*\{/);
    assert.match(css, /color-scheme:\s*dark;/);
    assert.match(css, /--lendora-canvas:\s*#121714;/);
    assert.match(css, /--lendora-text-primary:\s*#f5efe1;/);

    // Must never invert images/book covers/mascots or use brittle !important dark overrides
    assert.equal(/invert\(/i.test(css), false, 'must not use CSS filter invert()');
    const darkBlock = css.slice(css.indexOf(':root.dark'));
    assert.equal(
      /\.dark\s+\.[a-z0-9_-]+\s*\{[^}]*!important/i.test(darkBlock),
      false,
      'must not use !important dark mode override hacks'
    );

    // Pre-paint synchronous boot script in index.html prevents theme flash
    const indexHtml = readProjectFile('index.html');
    assert.ok(
      indexHtml.includes(THEME_STORAGE_KEY),
      'index.html must hydrate theme synchronously from lendora_theme_v1 before first paint'
    );
    assert.ok(indexHtml.includes("root.classList.add('dark')"));
  });

  it('renders accessible ThemeToggleButton variants and dark-safe LendoraLogo without image inversion', () => {
    const iconHtml = renderToStaticMarkup(
      React.createElement(ThemeToggleButton, {
        theme: 'light',
        onToggle: () => {},
        variant: 'icon',
      })
    );
    assert.match(iconHtml, /aria-pressed="false"/);
    assert.match(iconHtml, /Alternar para Modo Noturno/);

    const segmentedHtml = renderToStaticMarkup(
      React.createElement(ThemeToggleButton, {
        theme: 'dark',
        onToggle: () => {},
        variant: 'segmented',
        testId: 'profile-theme-toggle',
      })
    );
    assert.match(segmentedHtml, /data-testid="profile-theme-toggle-light"/);
    assert.match(segmentedHtml, /data-testid="profile-theme-toggle-dark"/);
    assert.match(segmentedHtml, /aria-pressed="true"/);

    const logoHtml = renderToStaticMarkup(
      React.createElement(LendoraLogo, { size: 'md' })
    );
    assert.match(logoHtml, /dark:hidden/);
    assert.match(logoHtml, /hidden dark:inline-flex/);
    assert.equal(logoHtml.includes('invert'), false);
  });

  it('keeps GameSaveData v6 (19 keys), coinWallet, firebase-applet-config.json, and zero Firestore reads strictly intact', () => {
    const beforeSave = createDefaultSaveData();
    const beforeSnapshot = JSON.stringify(beforeSave);
    const beforeWallet = createDefaultCoinWallet(beforeSave.profile.id);
    const beforeWalletSnapshot = JSON.stringify(beforeWallet);

    const storage = createMemoryStorage();
    const { doc } = createMockDocument();
    const nextTheme = toggleThemeMode('light');
    saveThemePreference(nextTheme, storage);
    applyThemeToDocument(nextTheme, doc);

    // Zero mutation to GameSaveData v6 (exact 19 keys) or coinWallet
    assert.equal(beforeSave.version, 6);
    assert.equal(Object.keys(beforeSave).length, 19);
    assert.equal(JSON.stringify(beforeSave), beforeSnapshot);
    assert.equal(JSON.stringify(beforeWallet), beforeWalletSnapshot);

    // Zero Firestore imports or reads in theme helper
    const themeSrc = readProjectFile('src/utils/theme.ts');
    assert.equal(themeSrc.includes('firebase/firestore'), false);
    assert.equal(/\bgetDoc\b/.test(themeSrc), false);
    assert.equal(/\bsetDoc\b/.test(themeSrc), false);
    assert.equal(/\bonSnapshot\b/.test(themeSrc), false);

    // Named Firestore database config preserved intact
    const firebaseConfig = JSON.parse(
      readProjectFile('firebase-applet-config.json')
    );
    assert.equal(
      firebaseConfig.firestoreDatabaseId,
      'ai-studio-aventuraentrepgi-4ae72501-b526-4220-b6b4-129f25c0f197'
    );
  });
});
