import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createDefaultSaveData } from '@/src/engine/gameEngine';
import {
  applyDynamicFavicon,
  deriveMascotMood,
  MASCOT_MOODS,
  resolveDynamicFaviconHref,
  type MascotMood,
} from '@/src/components/mascotExpressionHelpers';
import {
  CharacterBustAvatar,
  MascotColorProvider,
} from '@/src/components/CharacterMascots';
import { PawnAvatar } from '@/src/components/IllustratedIcons';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function readPngDimensions(relPath: string): { width: number; height: number } {
  const buf = fs.readFileSync(path.resolve(process.cwd(), relPath));
  assert.ok(buf.length >= 24, `${relPath} must be a valid PNG file`);
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(
    buf.subarray(0, 8).equals(pngMagic),
    `${relPath} must start with valid PNG magic bytes`
  );
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('Dynamic mascot expressions, cosmetic preservation & expressive owl PWA/favicon assets', () => {
  it('derives all 5 mascot moods purely from in-memory state with deterministic priority', () => {
    // 1. Default idle -> neutral
    assert.equal(
      deriveMascotMood({
        activeMission: null,
        streakSummary: {
          streakState: 'inactive',
          currentStreak: 0,
          todayGoalMet: false,
        },
      }),
      'neutral'
    );

    // 2. Streak at risk or club nudge -> sleepy_nudge
    assert.equal(
      deriveMascotMood({
        activeMission: null,
        streakSummary: {
          streakState: 'at_risk_today',
          currentStreak: 4,
          todayGoalMet: false,
        },
      }),
      'sleepy_nudge'
    );
    assert.equal(
      deriveMascotMood({
        activeMission: null,
        incomingNudgesCount: 1,
      }),
      'sleepy_nudge'
    );

    // 3. Today's goal completed -> streak_fire (overrides sleepy_nudge)
    assert.equal(
      deriveMascotMood({
        activeMission: null,
        incomingNudgesCount: 2,
        streakSummary: {
          streakState: 'completed_today',
          currentStreak: 5,
          todayGoalMet: true,
        },
      }),
      'streak_fire'
    );

    // 4. Active running or paused timer -> reading_focus (overrides streak_fire)
    assert.equal(
      deriveMascotMood({
        activeMission: { status: 'running' },
        streakSummary: {
          streakState: 'completed_today',
          currentStreak: 5,
          todayGoalMet: true,
        },
      }),
      'reading_focus'
    );
    assert.equal(
      deriveMascotMood({
        activeMission: { status: 'paused' },
      }),
      'reading_focus'
    );

    // 5. Celebration modal, pending board event, or finished timer -> celebrating (highest priority)
    assert.equal(
      deriveMascotMood({
        activeMission: { status: 'running' },
        isMissionTimerFinished: true,
      }),
      'celebrating'
    );
    assert.equal(
      deriveMascotMood({
        activeMission: { status: 'running' },
        isCelebratingModalOpen: true,
      }),
      'celebrating'
    );
    assert.equal(
      deriveMascotMood({
        activeMission: null,
        hasPendingBoardEvent: true,
      }),
      'celebrating'
    );
  });

  it('renders dynamic mood expressions while preserving equippedPawnColors, equippedAccessoryId and friend isolation', () => {
    const nonNeutralMoods: MascotMood[] = [
      'reading_focus',
      'streak_fire',
      'celebrating',
      'sleepy_nudge',
    ];

    for (const mood of nonNeutralMoods) {
      const html = renderToStaticMarkup(
        React.createElement(MascotColorProvider, {
          equippedPawnColors: { owl: ['pawn_color_owl_gray'] },
          equippedAccessoryId: 'acc_hat_apprentice',
          mascotMood: mood,
          children: React.createElement(PawnAvatar, {
            pawnId: 'owl',
            size: 'md',
            isCurrentUser: true,
          }),
        })
      );

      assert.match(
        html,
        new RegExp(`data-mascot-mood="${mood}"`),
        `expected data-mascot-mood="${mood}"`
      );
      assert.match(
        html,
        /data-testid="mascot-mood-expression"/,
        `expected expression overlay for mood ${mood}`
      );
      // Equipped color variant & accessory stay intact alongside dynamic mood expression
      assert.match(
        html,
        /data-recolor-pending="true"/,
        'equipped pawn color variant must remain wired'
      );
      assert.match(
        html,
        /data-testid="mascot-bust-accessory-overlay"/,
        'equipped accessory must remain rendered'
      );
    }

    // Neutral mood renders clean mascot with no expression badge overlay
    const neutralHtml = renderToStaticMarkup(
      React.createElement(MascotColorProvider, {
        equippedPawnColors: { owl: ['pawn_color_owl_gray'] },
        equippedAccessoryId: 'acc_hat_apprentice',
        mascotMood: 'neutral',
        children: React.createElement(CharacterBustAvatar, {
          pawnId: 'owl',
          size: 'md',
          isCurrentUser: true,
        }),
      })
    );
    assert.match(neutralHtml, /data-mascot-mood="neutral"/);
    assert.equal(neutralHtml.includes('data-testid="mascot-mood-expression"'), false);
    assert.match(neutralHtml, /data-testid="mascot-bust-accessory-overlay"/);

    // Friend isolation: isCurrentUser={false} does NOT leak current user's mood, color, or accessory
    const friendHtml = renderToStaticMarkup(
      React.createElement(MascotColorProvider, {
        equippedPawnColors: { owl: ['pawn_color_owl_gray'] },
        equippedAccessoryId: 'acc_hat_apprentice',
        mascotMood: 'celebrating',
        children: React.createElement(PawnAvatar, {
          pawnId: 'owl',
          size: 'md',
          isCurrentUser: false,
        }),
      })
    );
    assert.match(friendHtml, /data-mascot-mood="neutral"/);
    assert.equal(friendHtml.includes('data-testid="mascot-mood-expression"'), false);
    assert.equal(friendHtml.includes('data-recolor-pending="true"'), false);
    assert.equal(friendHtml.includes('data-testid="mascot-bust-accessory-overlay"'), false);
  });

  it('maps every mood to a distinct owl SVG favicon and safely updates document links', () => {
    const hrefs = MASCOT_MOODS.map((mood) => resolveDynamicFaviconHref(mood));
    assert.equal(new Set(hrefs).size, MASCOT_MOODS.length);
    for (const href of hrefs) {
      assert.match(href, /^\/favicon-owl-[a-z]+\.svg$/);
      const svgContent = readProjectFile(`public${href}`);
      assert.match(svgContent, /<svg\b/);
    }

    // Safe SSR no-op when document is null
    assert.equal(
      applyDynamicFavicon('reading_focus', null),
      '/favicon-owl-reading.svg'
    );

    // Lightweight DOM mock verifying runtime <link rel="icon"> href switching
    const attrs = new Map<string, string>([
      ['rel', 'icon'],
      ['type', 'image/svg+xml'],
      ['href', '/favicon-owl-neutral.svg'],
      ['data-lendora-dynamic-favicon', 'true'],
    ]);
    const mockLink = {
      rel: 'icon',
      type: 'image/svg+xml',
      getAttribute: (name: string) => attrs.get(name) ?? null,
      setAttribute: (name: string, value: string) => {
        attrs.set(name, value);
      },
    };
    const mockDoc = {
      head: { appendChild: () => undefined },
      querySelector: () => mockLink,
      createElement: () => mockLink,
    } as unknown as Document;

    applyDynamicFavicon('streak_fire', mockDoc);
    assert.equal(attrs.get('href'), '/favicon-owl-streak.svg');

    applyDynamicFavicon('celebrating', mockDoc);
    assert.equal(attrs.get('href'), '/favicon-owl-celebrating.svg');

    applyDynamicFavicon('sleepy_nudge', mockDoc);
    assert.equal(attrs.get('href'), '/favicon-owl-sleepy.svg');
  });

  it('preserves valid expressive owl PWA PNG icons, manifest.webmanifest, index.html, and VitePWA includeAssets', () => {
    assert.deepEqual(readPngDimensions('public/pwa-192x192.png'), {
      width: 192,
      height: 192,
    });
    assert.deepEqual(readPngDimensions('public/pwa-512x512.png'), {
      width: 512,
      height: 512,
    });
    assert.deepEqual(readPngDimensions('public/pwa-maskable-512x512.png'), {
      width: 512,
      height: 512,
    });
    assert.deepEqual(readPngDimensions('public/apple-touch-icon.png'), {
      width: 180,
      height: 180,
    });

    const manifest = JSON.parse(readProjectFile('public/manifest.webmanifest'));
    assert.equal(manifest.short_name, 'Lendora');
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.background_color, '#FAF5E8');
    assert.equal(manifest.theme_color, '#145338');
    assert.equal(
      manifest.icons.some(
        (icon: { src: string; sizes: string; purpose: string }) =>
          icon.src === '/pwa-192x192.png' &&
          icon.sizes === '192x192' &&
          icon.purpose === 'any'
      ),
      true
    );
    assert.equal(
      manifest.icons.some(
        (icon: { src: string; sizes: string; purpose: string }) =>
          icon.src === '/pwa-512x512.png' &&
          icon.sizes === '512x512' &&
          icon.purpose === 'any'
      ),
      true
    );
    assert.equal(
      manifest.icons.some(
        (icon: { src: string; sizes: string; purpose: string }) =>
          icon.src === '/pwa-maskable-512x512.png' &&
          icon.sizes === '512x512' &&
          icon.purpose === 'maskable'
      ),
      true
    );

    const indexHtml = readProjectFile('index.html');
    assert.match(indexHtml, /href="\/favicon-owl-neutral\.svg"/);
    assert.match(indexHtml, /data-lendora-dynamic-favicon="true"/);
    assert.match(indexHtml, /href="\/apple-touch-icon\.png"/);
    assert.match(indexHtml, /href="\/manifest\.webmanifest"/);

    const viteConfig = readProjectFile('vite.config.ts');
    for (const mood of MASCOT_MOODS) {
      const filename = resolveDynamicFaviconHref(mood).replace(/^\//, '');
      assert.ok(
        viteConfig.includes(`'${filename}'`),
        `vite.config.ts includeAssets must include ${filename}`
      );
    }
  });

  it('keeps GameSaveData v6 (19 keys), named Firestore config, and zero Firestore reads in mascot mood helpers intact', () => {
    const save = createDefaultSaveData();
    assert.equal(save.version, 6);
    assert.equal(Object.keys(save).length, 19);

    const firebaseConfig = JSON.parse(
      readProjectFile('firebase-applet-config.json')
    );
    assert.equal(
      firebaseConfig.firestoreDatabaseId,
      'ai-studio-aventuraentrepgi-4ae72501-b526-4220-b6b4-129f25c0f197'
    );

    const helperSrc = readProjectFile(
      'src/components/mascotExpressionHelpers.ts'
    );
    assert.equal(helperSrc.includes('firebase/firestore'), false);
    assert.equal(/\bgetDoc\b/.test(helperSrc), false);
    assert.equal(/\bonSnapshot\b/.test(helperSrc), false);
  });
});
