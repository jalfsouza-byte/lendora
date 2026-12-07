import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TROPHY_CATALOG } from '@/src/config/gameConfig';
import {
  addBook,
  completeBook,
  completeOnboarding,
  createDefaultSaveData,
} from '@/src/engine/gameEngine';
import type { ReadingStreakSummary } from '@/src/engine/readingStreak';
import type { GameSaveData, TrophyDefinition } from '@/src/types/game';
import {
  computeAllTrophiesProgress,
  computeTrophyProgress,
  getTrophyVisualTheme,
} from '../trophyProgress';
import {
  buildShareCardFileName,
  buildShareCardPayloadFromBookCelebration,
  buildShareCardPayloadFromEvent,
  getShareCardFeedbackMessage,
  renderCelebrationShareCard,
  resolveMascotImageSrc,
  resolveShareCardTheme,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_LOGO_SRC,
  SHARE_CARD_WIDTH,
  shareCardViaNavigator,
} from '../shareCardCanvas';
import {
  buildTrophyCelebrationEvent,
  collectAlreadyEarnedCelebrationKeys,
  detectNewCelebrationsForTransition,
} from '../celebrationEngine';

function makeSave(name = 'Clara'): GameSaveData {
  return completeOnboarding(createDefaultSaveData(), {
    name,
    readerTitle: 'Exploradora',
    pawnId: 'owl',
  });
}

function makeStreak(overrides: Partial<ReadingStreakSummary> = {}): ReadingStreakSummary {
  return {
    timeZone: 'America/Sao_Paulo',
    todayKey: '2026-11-30',
    currentStreak: 0,
    longestStreak: 0,
    totalCompletedDays: 0,
    todayEffectiveMs: 0,
    todayEffectiveMinutes: 0,
    todayGoalMet: false,
    todayRemainingMs: 600_000,
    todayRemainingMinutes: 10,
    todayProgressRatio: 0,
    streakState: 'inactive',
    daysByKey: {},
    completedDateKeys: [],
    earliestDateKey: null,
    hasLegacySessionsWithoutReliableTime: false,
    excludedFutureSessionsCount: 0,
    validSessionsCount: 0,
    ...overrides,
  };
}

describe('Troféus — Progresso determinístico ("quanto falta") e temas do relicário', () => {
  it('computes accurate deterministic progress for all 12 catalog trophies on fresh and progressed saves', () => {
    const fresh = makeSave();
    const initialKeyCount = Object.keys(fresh).length;
    const freshProgress = computeAllTrophiesProgress(fresh, '2026-11-30');
    assert.equal(freshProgress.size, TROPHY_CATALOG.length);

    const bookmark = freshProgress.get('relic_golden_bookmark')!;
    assert.equal(bookmark.unlocked, false);
    assert.equal(bookmark.current, 1);
    assert.equal(bookmark.target, 30);
    assert.equal(bookmark.counterLabel, '1 / 30 casas');
    assert.match(bookmark.remainingLabel, /Faltam 29 casas até a casa 30/);

    const threeCats = freshProgress.get('three_categories')!;
    assert.equal(threeCats.current, 0);
    assert.equal(threeCats.target, 3);
    assert.match(threeCats.remainingLabel, /Faltam 3 categorias/);

    const bingoMaster = freshProgress.get('bingo_master')!;
    assert.equal(bingoMaster.current, 0);
    assert.equal(bingoMaster.target, 16);

    // Advance by adding and completing a book (+6 steps -> tile 7; unlocks first_steps & first_book)
    let progressed = addBook(fresh, {
      title: 'Grande Sertão: Veredas',
      author: 'Guimarães Rosa',
      genre: 'Clássico',
      totalPages: 500,
      status: 'reading',
      personalReward: 'Café especial',
    });
    progressed = completeBook(progressed, progressed.books[0].id);

    const bookTrophyDef = TROPHY_CATALOG.find((t) => t.id === 'first_book')!;
    const bookProgress = computeTrophyProgress(bookTrophyDef, progressed, '2026-11-30');
    assert.equal(bookProgress.unlocked, true);
    assert.equal(bookProgress.ratio, 1);

    const bookmarkDef = TROPHY_CATALOG.find((t) => t.id === 'relic_golden_bookmark')!;
    const bookmarkAfter = computeTrophyProgress(bookmarkDef, progressed, '2026-11-30');
    assert.equal(bookmarkAfter.unlocked, false);
    assert.equal(bookmarkAfter.current, 7);
    assert.equal(bookmarkAfter.counterLabel, '7 / 30 casas');
    assert.match(bookmarkAfter.remainingLabel, /Faltam 23 casas até a casa 30/);

    // GameSaveData v6 19-key schema untouched
    assert.equal(Object.keys(progressed).length, initialKeyCount);
    assert.equal(progressed.version, 6);
  });

  it('assigns distinct editorial themes and frames to every trophy in catalog', () => {
    const allowedFrames = new Set([
      'compass_rose',
      'wax_seal',
      'shield',
      'bookplate',
      'medallion',
    ]);
    for (const trophy of TROPHY_CATALOG) {
      const theme = getTrophyVisualTheme(trophy);
      assert.ok(theme.categoryLabel.length > 0);
      assert.match(theme.accentHex, /^#[0-9A-Fa-f]{6}$/);
      assert.ok(allowedFrames.has(theme.frame));
    }
  });
});

describe('Celebrações em tela cheia — Detecção e idempotência estrita', () => {
  it('triggers daily_goal once on false->true transition and never repeats once seen', () => {
    const prev = makeSave();
    const next = makeSave();
    const prevStreak = makeStreak({ todayGoalMet: false, currentStreak: 0 });
    const nextStreak = makeStreak({
      todayGoalMet: true,
      currentStreak: 1,
      todayEffectiveMinutes: 15,
    });

    const first = detectNewCelebrationsForTransition({
      prevState: prev,
      nextState: next,
      prevStreak,
      nextStreak,
      seenKeys: new Set(),
    });
    assert.equal(first.length, 1);
    assert.equal(first[0].kind, 'daily_goal');
    assert.equal(first[0].eventKey, 'daily_goal:2026-11-30');

    // Second pass with seen key produces zero events (idempotent)
    const second = detectNewCelebrationsForTransition({
      prevState: prev,
      nextState: next,
      prevStreak,
      nextStreak,
      seenKeys: new Set([first[0].eventKey]),
    });
    assert.equal(second.length, 0);
  });

  it('prioritizes streak_milestone on milestone days (e.g. 7d) and detects new trophies simultaneously', () => {
    const prev = makeSave();
    let next = addBook(prev, {
      title: 'Duna',
      author: 'Frank Herbert',
      genre: 'Ficção Científica',
      totalPages: 680,
      status: 'reading',
      personalReward: '',
    });
    next = completeBook(next, next.books[0].id);

    const prevStreak = makeStreak({ todayGoalMet: false, currentStreak: 6 });
    const nextStreak = makeStreak({
      todayGoalMet: true,
      currentStreak: 7,
      longestStreak: 7,
      todayEffectiveMinutes: 25,
    });

    const events = detectNewCelebrationsForTransition({
      prevState: prev,
      nextState: next,
      prevStreak,
      nextStreak,
      seenKeys: new Set(),
    });

    const kinds = events.map((e) => e.kind);
    assert.ok(kinds.includes('streak_milestone'), 'Should include 7-day milestone');
    assert.ok(!kinds.includes('daily_goal'), 'Should not duplicate generic daily_goal on milestone day');
    assert.ok(events.some((e) => e.eventKey === 'streak_milestone:7'));
    assert.ok(events.some((e) => e.eventKey === 'trophy:first_book'));

    // Reload/hydration seeding collects all already-earned keys silently
    const seeded = new Set(collectAlreadyEarnedCelebrationKeys(next, nextStreak));
    assert.ok(seeded.has('trophy:first_book'));
    assert.ok(seeded.has('daily_goal:2026-11-30'));
    assert.ok(seeded.has('streak_milestone:3'));
    assert.ok(seeded.has('streak_milestone:7'));

    const afterReload = detectNewCelebrationsForTransition({
      prevState: prev,
      nextState: next,
      prevStreak,
      nextStreak,
      seenKeys: seeded,
    });
    assert.equal(afterReload.length, 0, 'Reload/cloud sync with seeded keys must never re-display celebrations');
  });
});

describe('Cartão compartilhável via HTML5 Canvas e UI do Relicário', () => {
  it('generates clean PNG filenames and renders all iconKinds on 1080x1350 Canvas without throwing', () => {
    const iconKinds: TrophyDefinition['iconKind'][] = [
      'flame',
      'book',
      'crown',
      'compass',
      'star',
      'key',
      'grid',
      'scroll',
      'lantern',
      'trophy',
    ];

    const noop = () => {};
    const mockCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
      font: '',
      textAlign: 'center',
      fillRect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arc: noop,
      arcTo: noop,
      bezierCurveTo: noop,
      quadraticCurveTo: noop,
      fill: noop,
      stroke: noop,
      clip: noop,
      save: noop,
      restore: noop,
      translate: noop,
      setLineDash: noop,
      fillText: noop,
      measureText: (txt: string) => ({ width: txt.length * 24 }),
    };

    for (const iconKind of iconKinds) {
      const trophy: TrophyDefinition = {
        id: `test_${iconKind}`,
        title: `Relíquia Épica (${iconKind})`,
        description: 'Descrição de conquista literária no tabuleiro.',
        category: 'relic',
        iconKind,
      };
      const event = buildTrophyCelebrationEvent({
        trophy,
        playerName: 'Clara',
        accentHex: '#145338',
      });
      const payload = buildShareCardPayloadFromEvent(event);

      const fakeCanvas = {
        width: 0,
        height: 0,
        getContext: () => mockCtx,
      } as unknown as HTMLCanvasElement;

      renderCelebrationShareCard(fakeCanvas, payload);
      assert.equal(fakeCanvas.width, SHARE_CARD_WIDTH);
      assert.equal(fakeCanvas.height, SHARE_CARD_HEIGHT);
      assert.match(buildShareCardFileName(payload), /^lendora-[a-z0-9-]+\.png$/);
    }
  });

  it('preserves TrophiesView headings, reliquary editorial palette, progress indicators, and HabitCelebrationModal controls', () => {
    const trophiesSrc = readFileSync(
      resolve(process.cwd(), 'src/components/TrophiesView.tsx'),
      'utf8'
    );
    const modalSrc = readFileSync(
      resolve(process.cwd(), 'src/components/trophies/HabitCelebrationModal.tsx'),
      'utf8'
    );

    assert.match(trophiesSrc, /Sala de Troféus e Recompensas/);
    assert.match(trophiesSrc, /Recompensas Pessoais/);
    assert.match(trophiesSrc, /TrophyReliquaryEmblem/);
    assert.match(trophiesSrc, /Celebrar e compartilhar/);
    assert.match(trophiesSrc, /data-testid="trophies-reliquary-grid"/);
    assert.match(trophiesSrc, /#FAF5E8/);
    assert.match(trophiesSrc, /#F2EBD9/);
    assert.match(trophiesSrc, /#231B15/);
    assert.match(trophiesSrc, /#145338/);
    assert.match(trophiesSrc, /#F5CE52/);

    assert.match(modalSrc, /data-testid="habit-celebration-modal"/);
    assert.match(modalSrc, /data-testid="celebration-share-canvas"/);
    assert.match(modalSrc, /Baixar PNG/);
    assert.match(modalSrc, /Compartilhar/);
    assert.match(modalSrc, /Continuar/);
    assert.match(modalSrc, /role="dialog"/);
    assert.match(modalSrc, /aria-modal="true"/);
    assert.match(modalSrc, /loadLendoraLogoImage/);
  });

  it('renders official Lendora logo via drawImage, applies golden #F5CE52 finish, preserves all fields, and omits generic slogan text', () => {
    assert.equal(SHARE_CARD_LOGO_SRC, '/images/logo-lendora.png');

    const logoPath = resolve(process.cwd(), 'public/images/logo-lendora.png');
    const logoBytes = readFileSync(logoPath);
    assert.ok(logoBytes.length > 1024);
    assert.equal(
      logoBytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
      true
    );

    const drawImageCalls: Array<{ w: number; h: number }> = [];
    const renderedTexts: string[] = [];
    const usedFills = new Set<string>();
    const gradientStops: string[] = [];

    const createRecorderCtx = () => {
      let currentFill = '';
      const noop = () => {};
      return {
        get fillStyle() {
          return currentFill;
        },
        set fillStyle(val: string | object) {
          if (typeof val === 'string') {
            currentFill = val;
            usedFills.add(val.toUpperCase());
          }
        },
        strokeStyle: '',
        lineWidth: 1,
        lineCap: 'round',
        lineJoin: 'round',
        font: '',
        textAlign: 'center',
        fillRect: noop,
        beginPath: noop,
        closePath: noop,
        moveTo: noop,
        lineTo: noop,
        arc: noop,
        arcTo: noop,
        bezierCurveTo: noop,
        quadraticCurveTo: noop,
        fill: noop,
        stroke: noop,
        clip: noop,
        save: noop,
        restore: noop,
        translate: noop,
        setLineDash: noop,
        createLinearGradient: () => ({
          addColorStop: (_offset: number, color: string) => {
            gradientStops.push(color.toUpperCase());
          },
        }),
        drawImage: (_img: unknown, _x: number, _y: number, w: number, h: number) => {
          drawImageCalls.push({ w, h });
        },
        fillText: (txt: string) => {
          renderedTexts.push(txt);
        },
        measureText: (txt: string) => ({ width: txt.length * 24 }),
      };
    };

    const payload = {
      kicker: 'Marco de ofensiva',
      title: '7 dias seguidos de leitura',
      subtitle: 'Uma semana inteira cultivando o hábito de ler.',
      accentHex: '#145338',
      iconKind: 'flame' as const,
      metricBadge: '7 dias',
      playerName: 'Clara',
      achievedDateLabel: '30 nov 2026',
      shareUrl: 'lendora.app',
    };

    // 1. With preloaded official logo image -> uses drawImage with preserved aspect ratio
    const ctxWithLogo = createRecorderCtx();
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => ctxWithLogo,
    } as unknown as HTMLCanvasElement;

    const fakeLogoImg = {
      naturalWidth: 1070,
      naturalHeight: 415,
    } as unknown as HTMLImageElement;

    renderCelebrationShareCard(fakeCanvas, payload, { logoImage: fakeLogoImg });

    assert.equal(drawImageCalls.length, 1, 'Official logo must be drawn via drawImage');
    assert.ok(drawImageCalls[0].w > 200 && drawImageCalls[0].h > 80);
    const ratio = drawImageCalls[0].w / drawImageCalls[0].h;
    assert.ok(Math.abs(ratio - 1070 / 415) < 0.05, 'Logo aspect ratio must be preserved');

    // Verify all data preserved & generic slogan removed
    const joined = renderedTexts.join(' | ');
    assert.match(joined, /MARCO DE OFENSIVA/);
    assert.match(joined, /7 dias seguidos/);
    assert.match(joined, /Uma semana inteira/);
    assert.match(joined, /Clara/);
    assert.match(joined, /7 dias/);
    assert.match(joined, /30 nov 2026/);
    assert.match(joined, /Lendora · lendora\.app/);
    assert.doesNotMatch(joined, /LEITURA E EXPEDIÇÃO/i);

    // Golden editorial finish present
    assert.ok(usedFills.has('#F5CE52') || gradientStops.includes('#F5CE52'));
    assert.ok(usedFills.has('#FAF5E8'));
    assert.ok(usedFills.has('#231B15'));

    // 2. Fallback without logoImage -> cleanly renders Lendora wordmark without throwing or generic slogan
    drawImageCalls.length = 0;
    renderedTexts.length = 0;
    renderCelebrationShareCard(fakeCanvas, payload, { logoImage: null });
    assert.equal(drawImageCalls.length, 0);
    assert.ok(renderedTexts.includes('Lendora'));
    assert.doesNotMatch(renderedTexts.join(' | '), /LEITURA E EXPEDIÇÃO/i);

    // Source verification: PNG blob generator awaits loadLendoraLogoImage
    const shareCardSrc = readFileSync(
      resolve(process.cwd(), 'src/components/trophies/shareCardCanvas.ts'),
      'utf8'
    );
    assert.match(shareCardSrc, /createShareCardPngBlob[\s\S]*?await loadLendoraLogoImage\(\)/);
  });

  it('applies distinct vibrant themes for streak, book, and journey achievements and integrates reader mascot with safe vector fallback', () => {
    const streakTheme = resolveShareCardTheme({
      iconKind: 'flame',
      kicker: 'Marco de Ofensiva',
      accentHex: '#D63B27',
    });
    const bookTheme = resolveShareCardTheme({
      iconKind: 'book',
      kicker: 'Livro Concluído',
      accentHex: '#145338',
    });
    const journeyTheme = resolveShareCardTheme({
      iconKind: 'compass',
      kicker: 'Relíquia da Expedição',
      accentHex: '#1C56D9',
    });

    assert.equal(streakTheme.kind, 'streak');
    assert.equal(bookTheme.kind, 'book');
    assert.equal(journeyTheme.kind, 'journey');
    assert.notEqual(streakTheme.stageTop, bookTheme.stageTop);
    assert.notEqual(bookTheme.stageTop, journeyTheme.stageTop);
    assert.notEqual(streakTheme.stageTop, journeyTheme.stageTop);

    assert.equal(resolveMascotImageSrc('fox'), '/images/raposa.png');
    assert.equal(resolveMascotImageSrc('owl'), '/images/coruja.png');
    assert.equal(
      resolveMascotImageSrc('fox', 'data:image/png;base64,abc'),
      'data:image/png;base64,abc'
    );

    const bookPayload = buildShareCardPayloadFromBookCelebration({
      celebration: {
        bookId: 'b1',
        bookTitle: 'O Hobbit',
        bookAuthor: 'J.R.R. Tolkien',
        bookSteps: 6,
        epicStepsAwarded: 0,
        newlyEligibleBingoPrompts: ['Fantasia'],
        unlockedPersonalRewards: [],
        unlockedTrophies: [],
      },
      playerName: 'Clara',
      pawnId: 'fox',
      achievedDateLabel: '07/12/2026',
    });
    assert.equal(bookPayload.themeKind, 'book');
    assert.equal(bookPayload.pawnId, 'fox');
    assert.equal(bookPayload.pawnImageSrc, '/images/raposa.png');
    assert.match(bookPayload.kicker, /Livro Concluído/i);
    assert.match(bookPayload.metricBadge, /\+6 casas/);

    const drawnImages: Array<{ img: unknown; w: number; h: number }> = [];
    const texts: string[] = [];
    const noop = () => {};
    const mockCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
      font: '',
      textAlign: 'center',
      fillRect: noop,
      rect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arc: noop,
      arcTo: noop,
      bezierCurveTo: noop,
      quadraticCurveTo: noop,
      fill: noop,
      stroke: noop,
      clip: noop,
      save: noop,
      restore: noop,
      translate: noop,
      setLineDash: noop,
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      drawImage: (img: unknown, _x: number, _y: number, w: number, h: number) => {
        drawnImages.push({ img, w, h });
      },
      fillText: (txt: string) => {
        texts.push(txt);
      },
      measureText: (txt: string) => ({ width: txt.length * 22 }),
    };

    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => mockCtx,
    } as unknown as HTMLCanvasElement;

    const fakeLogo = { naturalWidth: 1070, naturalHeight: 415 } as unknown as HTMLImageElement;
    const fakeMascot = { naturalWidth: 512, naturalHeight: 512 } as unknown as HTMLImageElement;

    // With logo + mascot -> both images rendered
    renderCelebrationShareCard(fakeCanvas, bookPayload, {
      logoImage: fakeLogo,
      mascotImage: fakeMascot,
    });
    assert.equal(drawnImages.length, 2);
    assert.equal(drawnImages[0].img, fakeLogo);
    assert.equal(drawnImages[1].img, fakeMascot);
    assert.ok(texts.includes('O Hobbit'));
    assert.ok(texts.includes('Raposa Cartógrafa'));

    // Without mascot image (network/test fallback) -> renders safely without throwing
    drawnImages.length = 0;
    texts.length = 0;
    renderCelebrationShareCard(fakeCanvas, bookPayload, {
      logoImage: null,
      mascotImage: null,
    });
    assert.equal(drawnImages.length, 0);
    assert.ok(texts.includes('C')); // Player monogram inside vector mascot crest fallback
    assert.ok(texts.includes('O Hobbit'));

    // BookCelebrationModal exposes share card controls without Epic Mission bonus regressions
    const bookModalSrc = readFileSync(
      resolve(process.cwd(), 'src/components/BookCelebrationModal.tsx'),
      'utf8'
    );
    assert.match(bookModalSrc, /data-testid="book-celebration-share-section"/);
    assert.match(bookModalSrc, /data-testid="book-celebration-share-canvas"/);
    assert.match(bookModalSrc, /Baixar PNG/);
    assert.match(bookModalSrc, /Compartilhar/);
    assert.match(bookModalSrc, /getShareCardFeedbackMessage/);
  });

  it('handles native file share, text/URL fallback, cancellation, and PNG download fallback with clear user messaging', async () => {
    const payload = {
      kicker: 'Marco de Ofensiva',
      title: '14 dias seguidos lendo!',
      subtitle: 'Constância literária no Lendora.',
      accentHex: '#D63B27',
      iconKind: 'flame' as const,
      metricBadge: 'Chama de 14 dias',
      playerName: 'Clara',
      achievedDateLabel: '07/12/2026',
      shareUrl: 'lendora.app',
      pawnId: 'owl' as const,
    };

    const dummyBlob = new Blob(['png-bytes'], { type: 'image/png' });

    // 1. Native file share supported -> shares PNG directly without downloading
    let sharedPayloads: ShareData[] = [];
    let downloadedFiles: string[] = [];
    const fileShareResult = await shareCardViaNavigator(payload, {
      createBlob: async () => dummyBlob,
      downloadBlob: (_b, fileName) => {
        downloadedFiles.push(fileName);
        return true;
      },
      navigatorLike: {
        canShare: (data?: ShareData) => Boolean(data?.files && data.files.length === 1),
        share: async (data?: ShareData) => {
          if (data) sharedPayloads.push(data);
        },
      },
    });
    assert.equal(fileShareResult, 'shared');
    assert.equal(sharedPayloads.length, 1);
    assert.equal(sharedPayloads[0].files?.length, 1);
    assert.equal(downloadedFiles.length, 0);
    assert.match(getShareCardFeedbackMessage(fileShareResult) ?? '', /compartilhado/i);

    // 2. canShare({ files }) unsupported, navigator.share available -> falls back to text + URL share
    sharedPayloads = [];
    downloadedFiles = [];
    const textShareResult = await shareCardViaNavigator(payload, {
      createBlob: async () => dummyBlob,
      downloadBlob: (_b, fileName) => {
        downloadedFiles.push(fileName);
        return true;
      },
      navigatorLike: {
        canShare: (data?: ShareData) => !data?.files,
        share: async (data?: ShareData) => {
          if (data) sharedPayloads.push(data);
        },
      },
    });
    assert.equal(textShareResult, 'shared_text');
    assert.equal(sharedPayloads.length, 1);
    assert.equal(sharedPayloads[0].url, 'https://lendora.app');
    assert.equal(downloadedFiles.length, 0);
    assert.match(getShareCardFeedbackMessage(textShareResult) ?? '', /Baixar PNG/i);

    // 3. User cancels native share sheet (AbortError) -> returns cancelled without downloading
    downloadedFiles = [];
    const cancelledResult = await shareCardViaNavigator(payload, {
      createBlob: async () => dummyBlob,
      downloadBlob: (_b, fileName) => {
        downloadedFiles.push(fileName);
        return true;
      },
      navigatorLike: {
        canShare: () => true,
        share: async () => {
          const err = new Error('User cancelled');
          err.name = 'AbortError';
          throw err;
        },
      },
    });
    assert.equal(cancelledResult, 'cancelled');
    assert.equal(downloadedFiles.length, 0);
    assert.equal(getShareCardFeedbackMessage(cancelledResult), null);

    // 4. Browser without navigator.share -> downloads PNG automatically with clear manual-share message
    downloadedFiles = [];
    const fallbackResult = await shareCardViaNavigator(payload, {
      createBlob: async () => dummyBlob,
      downloadBlob: (_b, fileName) => {
        downloadedFiles.push(fileName);
        return true;
      },
      navigatorLike: null,
    });
    assert.equal(fallbackResult, 'fallback_download');
    assert.equal(downloadedFiles.length, 1);
    assert.match(downloadedFiles[0], /^lendora-.*\.png$/);
    const fallbackMsg = getShareCardFeedbackMessage(fallbackResult) ?? '';
    assert.match(fallbackMsg, /não suporta envio direto de imagem/i);
    assert.match(fallbackMsg, /PNG foi baixado/i);
    assert.match(fallbackMsg, /WhatsApp\/Stories/i);

    // 5. Blob generation failure without native share -> returns failed cleanly
    const failedResult = await shareCardViaNavigator(payload, {
      createBlob: async () => null,
      downloadBlob: () => false,
      navigatorLike: null,
    });
    assert.equal(failedResult, 'failed');
    assert.match(getShareCardFeedbackMessage(failedResult) ?? '', /Não foi possível gerar/i);
  });
});
