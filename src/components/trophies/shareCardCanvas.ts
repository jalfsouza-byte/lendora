import { getPawnDefinition } from '@/src/config/gameConfig';
import type { BookCompletionCelebration, PawnId } from '@/src/types/game';
import type { CelebrationEvent } from './celebrationEngine';

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1350;
export const SHARE_CARD_LOGO_SRC = '/images/logo-lendora.png';

const DEFAULT_LOGO_ASPECT_RATIO = 1070 / 415;

export type ShareCardThemeKind = 'streak' | 'book' | 'journey';

export type ShareCardResult =
  | 'shared'
  | 'shared_text'
  | 'fallback_download'
  | 'cancelled'
  | 'failed';

export interface ShareCardPayload {
  kicker: string;
  title: string;
  subtitle: string;
  accentHex: string;
  iconKind: CelebrationEvent['iconKind'];
  metricBadge: string;
  playerName: string;
  achievedDateLabel: string;
  shareUrl?: string;
  /** Optional visual theme override; inferred automatically if omitted. */
  themeKind?: ShareCardThemeKind;
  /** Optional reader mascot ID integrated into the collectible card. */
  pawnId?: PawnId;
  /** Optional resolved mascot illustration src/dataUrl (defaults to official PNG). */
  pawnImageSrc?: string;
  /** Optional compact secondary stamp (e.g. author or territory note). */
  secondaryTag?: string;
}

export interface ShareCardLogoImageLike {
  naturalWidth?: number;
  naturalHeight?: number;
  width?: number;
  height?: number;
}

export interface RenderShareCardOptions {
  /** Preloaded official Lendora logo image (`/images/logo-lendora.png`). */
  logoImage?: (CanvasImageSource & ShareCardLogoImageLike) | null;
  /** Preloaded reader mascot illustration (falls back cleanly to vector emblem if absent). */
  mascotImage?: (CanvasImageSource & ShareCardLogoImageLike) | null;
}

export interface ShareCardThemeSpec {
  kind: ShareCardThemeKind;
  outerFrameTop: string;
  outerFrameMid: string;
  outerFrameBottom: string;
  stageTop: string;
  stageMid: string;
  stageBottom: string;
  horizonFar: string;
  horizonNear: string;
  sunbeamColor: string;
  ribbonBg: string;
  ribbonText: string;
  enamelRing: string;
  metricBadgeBg: string;
  metricBadgeText: string;
  sparkPrimary: string;
  sparkSecondary: string;
  footerBg: string;
  footerText: string;
}

const PAWN_FALLBACK_VISUALS: Record<
  PawnId,
  { bgHex: string; accentHex: string; label: string; initial: string }
> = {
  owl: { bgHex: '#F2CA6B', accentHex: '#A86708', label: 'Coruja', initial: 'C' },
  fox: { bgHex: '#F39C7B', accentHex: '#B8321F', label: 'Raposa', initial: 'R' },
  cat: { bgHex: '#A7BBE0', accentHex: '#33538A', label: 'Gato', initial: 'G' },
  frog: { bgHex: '#8CC98E', accentHex: '#145338', label: 'Sapo', initial: 'S' },
  wolf: { bgHex: '#E5B25D', accentHex: '#7A4C0C', label: 'Lobo', initial: 'L' },
  turtle: { bgHex: '#7FB6E6', accentHex: '#1B498A', label: 'Tartaruga', initial: 'T' },
};

const THEME_SPECS: Record<ShareCardThemeKind, ShareCardThemeSpec> = {
  streak: {
    kind: 'streak',
    outerFrameTop: '#FFE07A',
    outerFrameMid: '#F59F2A',
    outerFrameBottom: '#D63B27',
    stageTop: '#FF9B3D',
    stageMid: '#E04F2E',
    stageBottom: '#7E1E2B',
    horizonFar: 'rgba(92, 18, 28, 0.36)',
    horizonNear: 'rgba(58, 12, 22, 0.56)',
    sunbeamColor: 'rgba(255, 232, 145, 0.19)',
    ribbonBg: '#F5CE52',
    ribbonText: '#231B15',
    enamelRing: '#D63B27',
    metricBadgeBg: '#D63B27',
    metricBadgeText: '#FAF5E8',
    sparkPrimary: '#FFE57F',
    sparkSecondary: '#FAF5E8',
    footerBg: '#231B15',
    footerText: '#F5CE52',
  },
  book: {
    kind: 'book',
    outerFrameTop: '#FBE28A',
    outerFrameMid: '#37A873',
    outerFrameBottom: '#145338',
    stageTop: '#24A871',
    stageMid: '#156A48',
    stageBottom: '#0E3A2D',
    horizonFar: 'rgba(11, 46, 36, 0.38)',
    horizonNear: 'rgba(8, 34, 26, 0.58)',
    sunbeamColor: 'rgba(245, 206, 82, 0.18)',
    ribbonBg: '#F5CE52',
    ribbonText: '#231B15',
    enamelRing: '#145338',
    metricBadgeBg: '#145338',
    metricBadgeText: '#FAF5E8',
    sparkPrimary: '#F5CE52',
    sparkSecondary: '#B9F2D3',
    footerBg: '#145338',
    footerText: '#FAF5E8',
  },
  journey: {
    kind: 'journey',
    outerFrameTop: '#FFE38A',
    outerFrameMid: '#4C84E8',
    outerFrameBottom: '#1E3C82',
    stageTop: '#3176DE',
    stageMid: '#1E469C',
    stageBottom: '#142454',
    horizonFar: 'rgba(14, 25, 64, 0.42)',
    horizonNear: 'rgba(10, 18, 48, 0.62)',
    sunbeamColor: 'rgba(245, 206, 82, 0.2)',
    ribbonBg: '#F5CE52',
    ribbonText: '#231B15',
    enamelRing: '#1E469C',
    metricBadgeBg: '#1E469C',
    metricBadgeText: '#FAF5E8',
    sparkPrimary: '#F5CE52',
    sparkSecondary: '#CFE2FF',
    footerBg: '#1B2D5E',
    footerText: '#F5CE52',
  },
};

export function resolveShareCardTheme(
  payload: Pick<ShareCardPayload, 'themeKind' | 'iconKind' | 'kicker' | 'accentHex'>
): ShareCardThemeSpec {
  if (payload.themeKind && THEME_SPECS[payload.themeKind]) {
    return THEME_SPECS[payload.themeKind];
  }
  const normalizedKicker = (payload.kicker || '').toLowerCase();
  if (
    payload.iconKind === 'flame' ||
    normalizedKicker.includes('ofensiva') ||
    normalizedKicker.includes('meta diária') ||
    normalizedKicker.includes('chama')
  ) {
    return THEME_SPECS.streak;
  }
  if (
    payload.iconKind === 'book' ||
    payload.iconKind === 'scroll' ||
    normalizedKicker.includes('livro') ||
    normalizedKicker.includes('obra') ||
    normalizedKicker.includes('estante')
  ) {
    return THEME_SPECS.book;
  }
  return THEME_SPECS.journey;
}

export function resolveMascotImageSrc(
  pawnId?: PawnId,
  explicitSrc?: string
): string | null {
  if (explicitSrc && explicitSrc.trim()) {
    return explicitSrc.trim();
  }
  if (!pawnId) return null;
  const def = getPawnDefinition(pawnId);
  return def?.imagePath ?? null;
}

let cachedLogoSrc: string | null = null;
let cachedLogoImage: HTMLImageElement | null = null;
let pendingLogoLoad: Promise<HTMLImageElement | null> | null = null;

const cachedMascotImages = new Map<string, HTMLImageElement>();
const pendingMascotLoads = new Map<string, Promise<HTMLImageElement | null>>();

function loadCachedBrowserImage(
  src: string,
  cacheMap: Map<string, HTMLImageElement>,
  pendingMap: Map<string, Promise<HTMLImageElement | null>>
): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined' || !src) {
    return Promise.resolve(null);
  }
  const existing = cacheMap.get(src);
  if (existing && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  const inflight = pendingMap.get(src);
  if (inflight) {
    return inflight;
  }

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      pendingMap.delete(src);
      if (img.naturalWidth > 0) {
        cacheMap.set(src, img);
        resolve(img);
      } else {
        resolve(null);
      }
    };
    img.onerror = () => {
      pendingMap.delete(src);
      resolve(null);
    };
    img.src = src;
  });

  pendingMap.set(src, promise);
  return promise;
}

/**
 * Loads and caches the official Lendora logo (`/images/logo-lendora.png`) for
 * HTML5 Canvas rendering. Returns `null` gracefully in non-DOM environments or
 * if the image cannot be loaded, allowing a clean editorial fallback.
 */
export function loadLendoraLogoImage(
  src: string = SHARE_CARD_LOGO_SRC
): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  if (cachedLogoSrc === src && cachedLogoImage && cachedLogoImage.naturalWidth > 0) {
    return Promise.resolve(cachedLogoImage);
  }
  if (cachedLogoSrc === src && pendingLogoLoad) {
    return pendingLogoLoad;
  }

  cachedLogoSrc = src;
  pendingLogoLoad = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      pendingLogoLoad = null;
      if (img.naturalWidth > 0) {
        cachedLogoImage = img;
        resolve(img);
      } else {
        resolve(null);
      }
    };
    img.onerror = () => {
      pendingLogoLoad = null;
      resolve(null);
    };
    img.src = src;
  });

  return pendingLogoLoad;
}

/**
 * Loads and caches a reader mascot illustration for HTML5 Canvas rendering.
 * Never throws in headless/test environments or offline failures.
 */
export function loadMascotImage(
  src: string | null | undefined
): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return loadCachedBrowserImage(src, cachedMascotImages, pendingMascotLoads);
}

export function resolveShareUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    try {
      const url = new URL(window.location.origin);
      if (url.hostname && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
        return url.host;
      }
    } catch {
      // Fallback below
    }
  }
  return 'lendora.app';
}

export function buildShareCardPayloadFromEvent(
  event: CelebrationEvent,
  extras?: { pawnId?: PawnId; pawnImageSrc?: string }
): ShareCardPayload {
  const resolvedPawnId = extras?.pawnId ?? event.pawnId;
  const resolvedPawnImageSrc = resolveMascotImageSrc(
    resolvedPawnId,
    extras?.pawnImageSrc
  );

  let themeKind: ShareCardThemeKind = 'journey';
  if (event.kind === 'daily_goal' || event.kind === 'streak_milestone' || event.iconKind === 'flame') {
    themeKind = 'streak';
  } else if (event.iconKind === 'book' || event.iconKind === 'scroll') {
    themeKind = 'book';
  }

  return {
    kicker: event.kicker,
    title: event.title,
    subtitle: event.subtitle,
    accentHex: event.accentHex,
    iconKind: event.iconKind,
    metricBadge: event.metricBadge,
    playerName: event.playerName,
    achievedDateLabel: event.achievedDateLabel,
    shareUrl: resolveShareUrl(),
    themeKind,
    pawnId: resolvedPawnId,
    pawnImageSrc: resolvedPawnImageSrc ?? undefined,
  };
}

export function buildShareCardPayloadFromBookCelebration(params: {
  celebration: BookCompletionCelebration;
  playerName: string;
  pawnId?: PawnId;
  pawnImageSrc?: string;
  achievedDateLabel?: string;
}): ShareCardPayload {
  const { celebration, playerName, pawnId, pawnImageSrc, achievedDateLabel } = params;
  const resolvedPawnImageSrc = resolveMascotImageSrc(pawnId, pawnImageSrc);
  const dateLabel =
    achievedDateLabel ??
    (() => {
      try {
        return new Date().toLocaleDateString('pt-BR');
      } catch {
        return '';
      }
    })();

  const extraBits: string[] = [];
  if (celebration.unlockedTrophies.length > 0) {
    extraBits.push(
      `${celebration.unlockedTrophies.length} ${
        celebration.unlockedTrophies.length === 1 ? 'troféu' : 'troféus'
      }`
    );
  }
  if (celebration.newlyEligibleBingoPrompts.length > 0) {
    extraBits.push('Bingo liberado');
  }
  const suffix =
    extraBits.length > 0
      ? ` · ${extraBits.join(' · ')}`
      : ' · Obra registrada na estante do Lendora.';

  return {
    kicker: 'Livro Concluído',
    title: celebration.bookTitle,
    subtitle: `por ${celebration.bookAuthor}${suffix}`,
    accentHex: '#145338',
    iconKind: 'book',
    metricBadge: `+${celebration.bookSteps} casas na jornada`,
    playerName: playerName || 'Explorador',
    achievedDateLabel: dateLabel,
    shareUrl: resolveShareUrl(),
    themeKind: 'book',
    pawnId,
    pawnImageSrc: resolvedPawnImageSrc ?? undefined,
    secondaryTag: celebration.bookAuthor,
  };
}

function createSafeLinearGradient(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: ReadonlyArray<readonly [number, string]>,
  fallbackColor: string
): string | CanvasGradient {
  if (typeof ctx.createLinearGradient !== 'function') {
    return fallbackColor;
  }
  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  return grad;
}

function createSafeRadialGradient(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  r0: number,
  x1: number,
  y1: number,
  r1: number,
  stops: ReadonlyArray<readonly [number, string]>,
  fallbackColor: string
): string | CanvasGradient {
  if (typeof ctx.createRadialGradient !== 'function') {
    return fallbackColor;
  }
  const grad = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  return grad;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawFourPointSpark(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  fillColor = '#F5CE52',
  strokeColor: string | null = '#231B15'
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = (Math.PI / 4) * i - Math.PI / 2;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fillColor;
  ctx.fill();
  if (strokeColor) {
    ctx.lineWidth = Math.max(2, outerRadius * 0.14);
    ctx.strokeStyle = strokeColor;
    ctx.stroke();
  }
  ctx.restore();
}

function drawFivePointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  fillColor: string,
  strokeColor: string | null = '#231B15'
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fillColor;
  ctx.fill();
  if (strokeColor) {
    ctx.lineWidth = Math.max(2, outerRadius * 0.16);
    ctx.strokeStyle = strokeColor;
    ctx.stroke();
  }
  ctx.restore();
}

function drawDiamondOrnament(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fillColor: string,
  strokeColor = '#231B15'
) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - ry);
  ctx.lineTo(cx + rx, cy);
  ctx.lineTo(cx, cy + ry);
  ctx.lineTo(cx - rx, cy);
  ctx.closePath();
  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = strokeColor;
  ctx.stroke();
  ctx.restore();
}

function drawEditorialCornerOrnaments(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  right: number,
  bottom: number,
  color = '#B47608'
) {
  const len = 28;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const corners: Array<[number, number, number, number]> = [
    [left, top, 1, 1],
    [right, top, -1, 1],
    [left, bottom, 1, -1],
    [right, bottom, -1, -1],
  ];

  for (const [x, y, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy * len);
    ctx.lineTo(x, y);
    ctx.lineTo(x + dx * len, y);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x + dx * 12, y + dy * 12, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
}

function drawStageSunbeams(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  beamColor: string,
  rayCount = 14
) {
  ctx.save();
  ctx.fillStyle = beamColor;
  const step = (Math.PI * 2) / rayCount;
  const halfBeam = step * 0.24;
  for (let i = 0; i < rayCount; i++) {
    const a = i * step - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a - halfBeam) * radius, cy + Math.sin(a - halfBeam) * radius);
    ctx.lineTo(cx + Math.cos(a + halfBeam) * radius, cy + Math.sin(a + halfBeam) * radius);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawThematicStageScenery(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  width: number,
  height: number,
  theme: ShareCardThemeSpec
) {
  const bottom = top + height;
  const cx = left + width / 2;
  const cy = top + height * 0.56;

  // Radial sunburst + soft glowing halo
  drawStageSunbeams(ctx, cx, cy, width * 0.72, theme.sunbeamColor, 16);

  ctx.beginPath();
  ctx.arc(cx, cy, 245, 0, Math.PI * 2);
  ctx.fillStyle = createSafeRadialGradient(
    ctx,
    cx,
    cy,
    24,
    cx,
    cy,
    245,
    [
      [0, 'rgba(255, 244, 198, 0.36)'],
      [0.6, 'rgba(245, 206, 82, 0.12)'],
      [1, 'rgba(245, 206, 82, 0)'],
    ],
    'rgba(245, 206, 82, 0.14)'
  );
  ctx.fill();

  // Illustrated horizon silhouettes suited to each achievement domain
  if (theme.kind === 'streak') {
    // Rolling sunset ridges + cozy glowing campfire hills
    ctx.beginPath();
    ctx.moveTo(left, bottom);
    ctx.lineTo(left, bottom - 115);
    ctx.quadraticCurveTo(left + width * 0.22, bottom - 175, left + width * 0.48, bottom - 110);
    ctx.quadraticCurveTo(left + width * 0.76, bottom - 185, left + width, bottom - 120);
    ctx.lineTo(left + width, bottom);
    ctx.closePath();
    ctx.fillStyle = theme.horizonFar;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(left, bottom);
    ctx.lineTo(left, bottom - 68);
    ctx.quadraticCurveTo(left + width * 0.3, bottom - 116, left + width * 0.62, bottom - 62);
    ctx.quadraticCurveTo(left + width * 0.85, bottom - 104, left + width, bottom - 58);
    ctx.lineTo(left + width, bottom);
    ctx.closePath();
    ctx.fillStyle = theme.horizonNear;
    ctx.fill();

    // Floating warm embers
    const embers: Array<[number, number, number]> = [
      [left + 120, top + 120, 6],
      [left + 185, top + 240, 4.5],
      [left + width - 130, top + 135, 6.5],
      [left + width - 190, top + 265, 4.5],
      [left + 250, top + 90, 4],
      [left + width - 255, top + 95, 5],
    ];
    for (const [ex, ey, er] of embers) {
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fillStyle = theme.sparkPrimary;
      ctx.fill();
    }
  } else if (theme.kind === 'book') {
    // Botanical sanctuary arches + stylized reading hills & leaves
    ctx.beginPath();
    ctx.moveTo(left, bottom);
    ctx.lineTo(left, bottom - 108);
    ctx.quadraticCurveTo(left + width * 0.28, bottom - 165, left + width * 0.52, bottom - 96);
    ctx.quadraticCurveTo(left + width * 0.78, bottom - 160, left + width, bottom - 104);
    ctx.lineTo(left + width, bottom);
    ctx.closePath();
    ctx.fillStyle = theme.horizonFar;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(left, bottom);
    ctx.lineTo(left, bottom - 60);
    ctx.quadraticCurveTo(left + width * 0.25, bottom - 95, left + width * 0.5, bottom - 58);
    ctx.quadraticCurveTo(left + width * 0.75, bottom - 98, left + width, bottom - 54);
    ctx.lineTo(left + width, bottom);
    ctx.closePath();
    ctx.fillStyle = theme.horizonNear;
    ctx.fill();

    // Stylized botanical leaf sprigs flanking the stage corners
    const leafClusters: Array<[number, number, number]> = [
      [left + 84, bottom - 92, 1],
      [left + width - 84, bottom - 92, -1],
    ];
    for (const [lx, ly, dir] of leafClusters) {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.fillStyle = 'rgba(185, 242, 211, 0.25)';
      ctx.strokeStyle = 'rgba(250, 245, 232, 0.32)';
      ctx.lineWidth = 2.5;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(0, k * 14);
        ctx.quadraticCurveTo(dir * (38 - k * 5), -26 + k * 10, dir * (58 - k * 8), 8 + k * 12);
        ctx.quadraticCurveTo(dir * (26 - k * 4), 24 + k * 12, 0, k * 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  } else {
    // Cartographic starry peaks + subtle celestial rings for expedition/trophies
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 206, 82, 0.24)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.arc(cx, cy, 224, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Distant jagged expedition peaks
    ctx.beginPath();
    ctx.moveTo(left, bottom);
    ctx.lineTo(left, bottom - 96);
    ctx.lineTo(left + width * 0.16, bottom - 158);
    ctx.lineTo(left + width * 0.34, bottom - 102);
    ctx.lineTo(left + width * 0.66, bottom - 108);
    ctx.lineTo(left + width * 0.84, bottom - 168);
    ctx.lineTo(left + width, bottom - 96);
    ctx.lineTo(left + width, bottom);
    ctx.closePath();
    ctx.fillStyle = theme.horizonFar;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(left, bottom);
    ctx.lineTo(left, bottom - 62);
    ctx.quadraticCurveTo(left + width * 0.5, bottom - 108, left + width, bottom - 58);
    ctx.lineTo(left + width, bottom);
    ctx.closePath();
    ctx.fillStyle = theme.horizonNear;
    ctx.fill();

    // Constellation dots
    const stars: Array<[number, number, number]> = [
      [left + 110, top + 118, 4.5],
      [left + 168, top + 160, 3.5],
      [left + 132, top + 216, 4],
      [left + width - 116, top + 124, 4.5],
      [left + width - 172, top + 178, 3.5],
      [left + width - 122, top + 230, 4],
    ];
    for (const [sx, sy, sr] of stars) {
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fillStyle = theme.sparkSecondary;
      ctx.fill();
    }
  }

  // Expressive flanking stars & sparkles around the hero centerpiece
  drawFourPointSpark(ctx, left + 130, cy - 28, 26, 9, theme.sparkPrimary, '#231B15');
  drawFourPointSpark(ctx, left + width - 130, cy - 28, 26, 9, theme.sparkPrimary, '#231B15');
  drawFivePointStar(ctx, left + 204, cy + 88, 16, 7.5, theme.sparkSecondary, '#231B15');
  drawFivePointStar(ctx, left + width - 204, cy + 88, 16, 7.5, theme.sparkSecondary, '#231B15');
  drawFourPointSpark(ctx, left + 190, cy - 118, 14, 5, '#FAF5E8', null);
  drawFourPointSpark(ctx, left + width - 190, cy - 118, 14, 5, '#FAF5E8', null);
}

function drawRibbonBanner(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  bgHex: string,
  textHex: string
) {
  ctx.save();
  ctx.font = '800 26px system-ui, -apple-system, sans-serif';
  const measuredW = Math.min(Math.max(ctx.measureText(text).width + 76, 300), 700);
  const bannerH = 54;
  const x = cx - measuredW / 2;
  const y = cy - bannerH / 2;

  // Left & right ribbon swallowtails
  const tailW = 34;
  ctx.fillStyle = '#C98F14';
  ctx.strokeStyle = '#231B15';
  ctx.lineWidth = 4;

  // Left tail
  ctx.beginPath();
  ctx.moveTo(x + 12, y + 8);
  ctx.lineTo(x - tailW, y + 8);
  ctx.lineTo(x - tailW + 16, cy + 6);
  ctx.lineTo(x - tailW, y + bannerH + 6);
  ctx.lineTo(x + 12, y + bannerH + 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Right tail
  ctx.beginPath();
  ctx.moveTo(x + measuredW - 12, y + 8);
  ctx.lineTo(x + measuredW + tailW, y + 8);
  ctx.lineTo(x + measuredW + tailW - 16, cy + 6);
  ctx.lineTo(x + measuredW + tailW, y + bannerH + 6);
  ctx.lineTo(x + measuredW - 12, y + bannerH + 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Hard ink shadow behind ribbon body
  ctx.fillStyle = '#231B15';
  drawRoundedRect(ctx, x, y + 6, measuredW, bannerH, 14);
  ctx.fill();

  // Ribbon main body
  ctx.fillStyle = bgHex;
  drawRoundedRect(ctx, x, y, measuredW, bannerH, 14);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Tiny decorative stars inside the ribbon ends
  drawFourPointSpark(ctx, x + 22, cy, 8, 3, textHex, null);
  drawFourPointSpark(ctx, x + measuredW - 22, cy, 8, 3, textHex, null);

  ctx.fillStyle = textHex;
  ctx.textAlign = 'center';
  ctx.fillText(text, cx, cy + 9);
  ctx.restore();
}

function drawFallbackBrandMark(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  // Golden circular book emblem matching official Lendora brand mark
  const emblemX = cx - 142;
  ctx.beginPath();
  ctx.arc(emblemX, cy, 32, 0, Math.PI * 2);
  ctx.fillStyle = '#F5CE52';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Minimal open book stroke inside emblem
  ctx.beginPath();
  ctx.moveTo(emblemX, cy - 10);
  ctx.quadraticCurveTo(emblemX - 9, cy - 15, emblemX - 18, cy - 10);
  ctx.lineTo(emblemX - 18, cy + 11);
  ctx.quadraticCurveTo(emblemX - 9, cy + 6, emblemX, cy + 11);
  ctx.quadraticCurveTo(emblemX + 9, cy + 6, emblemX + 18, cy + 11);
  ctx.lineTo(emblemX + 18, cy - 10);
  ctx.quadraticCurveTo(emblemX + 9, cy - 15, emblemX, cy - 10);
  ctx.moveTo(emblemX, cy - 10);
  ctx.lineTo(emblemX, cy + 11);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Official serif wordmark + terracotta period accent
  ctx.fillStyle = '#231B15';
  ctx.font = '800 60px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'left';
  ctx.fillText('Lendora', emblemX + 44, cy + 20);

  const wordWidth = ctx.measureText('Lendora').width;
  ctx.beginPath();
  ctx.arc(emblemX + 44 + wordWidth + 13, cy + 12, 7.5, 0, Math.PI * 2);
  ctx.fillStyle = '#D63B27';
  ctx.fill();
  ctx.restore();
}

function drawMascotPortraitMedallion(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  pawnId: PawnId | undefined,
  playerName: string,
  mascotImage: (CanvasImageSource & ShareCardLogoImageLike) | null
) {
  const visual = pawnId ? PAWN_FALLBACK_VISUALS[pawnId] : PAWN_FALLBACK_VISUALS.owl;
  ctx.save();

  // Hard ink drop shadow
  ctx.beginPath();
  ctx.arc(cx, cy + 5, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#231B15';
  ctx.fill();

  // Golden sticker outer rim
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#F5CE52';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Inner colorful background disc
  const innerR = radius - 7;
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fillStyle = visual.bgHex;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  const natW = mascotImage?.naturalWidth ?? mascotImage?.width ?? 0;
  const natH = mascotImage?.naturalHeight ?? mascotImage?.height ?? 0;
  const canDrawMascot =
    Boolean(mascotImage) &&
    typeof ctx.drawImage === 'function' &&
    (natW > 0 || natH > 0);

  if (canDrawMascot && mascotImage) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, innerR - 1.5, 0, Math.PI * 2);
    ctx.clip();

    const aspect = natW > 0 && natH > 0 ? natW / natH : 1;
    const boxSize = innerR * 2.02;
    let drawW = boxSize;
    let drawH = boxSize;
    if (aspect > 1) {
      drawH = boxSize;
      drawW = boxSize * aspect;
    } else {
      drawW = boxSize;
      drawH = boxSize / aspect;
    }
    ctx.drawImage(
      mascotImage,
      Math.round(cx - drawW / 2),
      Math.round(cy - drawH / 2 + innerR * 0.06),
      Math.round(drawW),
      Math.round(drawH)
    );
    ctx.restore();
  } else {
    // Charming illustrated vector mascot crest fallback (zero broken images in offline/test)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, innerR - 2, 0, Math.PI * 2);
    ctx.fillStyle = createSafeRadialGradient(
      ctx,
      cx - 10,
      cy - 12,
      6,
      cx,
      cy,
      innerR,
      [
        [0, '#FFFDF5'],
        [0.45, visual.bgHex],
        [1, visual.accentHex],
      ],
      visual.bgHex
    );
    ctx.fill();

    // Cute stylized book-explorer ears/crest + monogram
    ctx.fillStyle = '#FAF5E8';
    ctx.strokeStyle = '#231B15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy + 4, innerR * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const initial =
      (playerName || visual.initial).trim().charAt(0).toUpperCase() || visual.initial;
    ctx.fillStyle = '#231B15';
    ctx.font = '800 34px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.fillText(initial, cx, cy + 16);

    // Tiny golden star crown on top of the crest
    drawFourPointSpark(ctx, cx, cy - innerR * 0.62, 10, 4, '#F5CE52', '#231B15');
    ctx.restore();
  }

  ctx.restore();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let clipped = rest;
        while (clipped.length > 3 && ctx.measureText(`${clipped}…`).width > maxWidth) {
          clipped = clipped.slice(0, -1).trimEnd();
        }
        lines.push(clipped === rest ? rest : `${clipped}…`);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function drawCenterSymbol(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  iconKind: CelebrationEvent['iconKind']
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#231B15';
  ctx.fillStyle = '#231B15';
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (iconKind) {
    case 'flame': {
      ctx.beginPath();
      ctx.moveTo(0, -62);
      ctx.bezierCurveTo(40, -22, 52, 12, 40, 44);
      ctx.bezierCurveTo(28, 64, -28, 64, -40, 44);
      ctx.bezierCurveTo(-52, 14, -32, -16, -15, -32);
      ctx.bezierCurveTo(-17, -11, -6, -7, 0, -62);
      ctx.closePath();
      ctx.fillStyle = '#D63B27';
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.bezierCurveTo(17, 6, 20, 24, 13, 39);
      ctx.bezierCurveTo(6, 48, -6, 48, -13, 39);
      ctx.bezierCurveTo(-20, 24, -15, 8, 0, -12);
      ctx.closePath();
      ctx.fillStyle = '#F5CE52';
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'book': {
      // Vibrant illustrated open storybook with crimson bookmark ribbon
      ctx.fillStyle = '#FAF5E8';
      ctx.beginPath();
      ctx.moveTo(0, -32);
      ctx.quadraticCurveTo(-30, -45, -60, -32);
      ctx.lineTo(-60, 40);
      ctx.quadraticCurveTo(-30, 26, 0, 40);
      ctx.quadraticCurveTo(30, 26, 60, 40);
      ctx.lineTo(60, -32);
      ctx.quadraticCurveTo(30, -45, 0, -32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bookmark ribbon
      ctx.fillStyle = '#D63B27';
      ctx.beginPath();
      ctx.moveTo(14, -34);
      ctx.lineTo(30, -34);
      ctx.lineTo(30, 8);
      ctx.lineTo(22, 0);
      ctx.lineTo(14, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, -32);
      ctx.lineTo(0, 40);
      ctx.stroke();
      break;
    }

    case 'crown': {
      ctx.beginPath();
      ctx.moveTo(-54, 34);
      ctx.lineTo(-60, -20);
      ctx.lineTo(-24, 6);
      ctx.lineTo(0, -42);
      ctx.lineTo(24, 6);
      ctx.lineTo(60, -20);
      ctx.lineTo(54, 34);
      ctx.closePath();
      ctx.fillStyle = '#F5CE52';
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'compass': {
      ctx.beginPath();
      ctx.arc(0, 0, 52, 0, Math.PI * 2);
      ctx.fillStyle = '#FAF5E8';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -38);
      ctx.lineTo(13, 0);
      ctx.lineTo(0, 38);
      ctx.lineTo(-13, 0);
      ctx.closePath();
      ctx.fillStyle = '#D63B27';
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const radius = i % 2 === 0 ? 54 : 24;
        const angle = (Math.PI / 5) * i - Math.PI / 2;
        const px = Math.cos(angle) * radius;
        const py = Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = '#F5CE52';
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'key': {
      ctx.beginPath();
      ctx.arc(-26, 0, 24, 0, Math.PI * 2);
      ctx.fillStyle = '#F5CE52';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-2, 0);
      ctx.lineTo(54, 0);
      ctx.moveTo(34, 0);
      ctx.lineTo(34, 20);
      ctx.moveTo(50, 0);
      ctx.lineTo(50, 16);
      ctx.stroke();
      break;
    }

    case 'grid': {
      ctx.fillStyle = '#FAF5E8';
      drawRoundedRect(ctx, -44, -44, 88, 88, 12);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-44, 0);
      ctx.lineTo(44, 0);
      ctx.moveTo(0, -44);
      ctx.lineTo(0, 44);
      ctx.stroke();
      ctx.fillStyle = '#F5CE52';
      ctx.fillRect(-38, -38, 32, 32);
      ctx.fillRect(6, 6, 32, 32);
      break;
    }

    case 'scroll': {
      ctx.fillStyle = '#FAF5E8';
      drawRoundedRect(ctx, -40, -48, 80, 96, 12);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-20, -20);
      ctx.lineTo(20, -20);
      ctx.moveTo(-20, 0);
      ctx.lineTo(20, 0);
      ctx.moveTo(-20, 20);
      ctx.lineTo(10, 20);
      ctx.stroke();
      break;
    }

    case 'lantern':
    case 'trophy':
    default: {
      ctx.beginPath();
      ctx.moveTo(-34, -44);
      ctx.lineTo(34, -44);
      ctx.lineTo(24, 6);
      ctx.quadraticCurveTo(0, 26, -24, 6);
      ctx.closePath();
      ctx.fillStyle = '#F5CE52';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 16);
      ctx.lineTo(0, 42);
      ctx.moveTo(-24, 42);
      ctx.lineTo(24, 42);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

/**
 * Renders an illustrated, colorful collectible-adventure Lendora share card
 * onto a 1080x1350 HTML5 Canvas (4:5 portrait for WhatsApp & Stories).
 * Integrates thematic backgrounds, golden ribbons, official Lendora branding,
 * and the reader's mascot portrait with graceful vector fallbacks.
 */
export function renderCelebrationShareCard(
  canvas: HTMLCanvasElement,
  payload: ShareCardPayload,
  options?: RenderShareCardOptions
): void {
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = SHARE_CARD_WIDTH;
  const H = SHARE_CARD_HEIGHT;
  const theme = resolveShareCardTheme(payload);

  // 1. Vibrant collectible outer bleed (colorful adventure trading-card border)
  ctx.fillStyle = createSafeLinearGradient(
    ctx,
    0,
    0,
    W,
    H,
    [
      [0, theme.outerFrameTop],
      [0.48, theme.outerFrameMid],
      [1, theme.outerFrameBottom],
    ],
    theme.outerFrameMid
  );
  ctx.fillRect(0, 0, W, H);

  // Outer golden foil frame mat with bold ink contour
  ctx.fillStyle = createSafeLinearGradient(
    ctx,
    24,
    24,
    W - 24,
    H - 24,
    [
      [0, '#FFF1B3'],
      [0.45, '#F5CE52'],
      [1, '#CF9517'],
    ],
    '#F5CE52'
  );
  drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 44);
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Decorative corner studs on the gold frame
  drawDiamondOrnament(ctx, 52, 52, 9, 9, '#FAF5E8', '#231B15');
  drawDiamondOrnament(ctx, W - 52, 52, 9, 9, '#FAF5E8', '#231B15');
  drawDiamondOrnament(ctx, 52, H - 52, 9, 9, '#FAF5E8', '#231B15');
  drawDiamondOrnament(ctx, W - 52, H - 52, 9, 9, '#FAF5E8', '#231B15');

  // Inner collectible card shell
  const cardX = 52;
  const cardY = 52;
  const cardW = W - 104;
  const cardH = H - 104;

  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.clip();

  // Warm archival parchment base for the lower editorial area
  ctx.fillStyle = '#FAF5E8';
  ctx.fillRect(cardX, cardY, cardW, cardH);

  // 2. Luminous Golden Editorial Brand Header (y: 52..216)
  const headerH = 164;
  ctx.fillStyle = createSafeLinearGradient(
    ctx,
    cardX,
    cardY,
    cardX,
    cardY + headerH,
    [
      [0, '#FFFDF6'],
      [0.7, '#FAF0CE'],
      [1, '#F6DF9A'],
    ],
    '#FAF5E8'
  );
  ctx.fillRect(cardX, cardY, cardW, headerH);

  // Top gold crown foil strip
  ctx.fillStyle = '#F5CE52';
  ctx.fillRect(cardX, cardY, cardW, 14);

  // Flanking golden stars inside brand header
  drawFourPointSpark(ctx, cardX + 76, cardY + 90, 14, 5, '#F5CE52', '#231B15');
  drawFourPointSpark(ctx, cardX + cardW - 76, cardY + 90, 14, 5, '#F5CE52', '#231B15');

  // Official Logo (or clean Lendora brand fallback)
  const logoImage = options?.logoImage ?? null;
  const logoNatW = logoImage?.naturalWidth ?? logoImage?.width ?? 0;
  const logoNatH = logoImage?.naturalHeight ?? logoImage?.height ?? 0;
  const canDrawLogo =
    Boolean(logoImage) &&
    typeof ctx.drawImage === 'function' &&
    (logoNatW > 0 || logoNatH > 0);

  if (canDrawLogo && logoImage) {
    const aspect =
      logoNatW > 0 && logoNatH > 0
        ? logoNatW / logoNatH
        : DEFAULT_LOGO_ASPECT_RATIO;
    const maxW = 390;
    const maxH = 122;
    let drawW = maxW;
    let drawH = drawW / aspect;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * aspect;
    }
    const drawX = Math.round((W - drawW) / 2);
    const drawY = Math.round(cardY + 90 - drawH / 2);
    ctx.drawImage(logoImage, drawX, drawY, drawW, drawH);
  } else {
    drawFallbackBrandMark(ctx, W / 2, cardY + 92);
  }

  // 3. Vibrant Illustrated Hero Stage (y: 216..672)
  const stageY = cardY + headerH;
  const stageH = 456;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cardX, stageY);
  ctx.lineTo(cardX + cardW, stageY);
  ctx.lineTo(cardX + cardW, stageY + stageH);
  ctx.lineTo(cardX, stageY + stageH);
  ctx.closePath();
  ctx.clip();

  ctx.fillStyle = createSafeLinearGradient(
    ctx,
    cardX,
    stageY,
    cardX,
    stageY + stageH,
    [
      [0, theme.stageTop],
      [0.54, theme.stageMid],
      [1, theme.stageBottom],
    ],
    theme.stageMid
  );
  ctx.fillRect(cardX, stageY, cardW, stageH);

  drawThematicStageScenery(ctx, cardX, stageY, cardW, stageH, theme);
  ctx.restore();

  // Crisp ink dividers around hero stage
  ctx.strokeStyle = '#231B15';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(cardX, stageY);
  ctx.lineTo(cardX + cardW, stageY);
  ctx.moveTo(cardX, stageY + stageH);
  ctx.lineTo(cardX + cardW, stageY + stageH);
  ctx.stroke();

  // Golden foil trim band separating stage from parchment story area
  ctx.fillStyle = '#F5CE52';
  ctx.fillRect(cardX, stageY + stageH, cardW, 12);
  ctx.strokeStyle = '#231B15';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cardX, stageY + stageH + 12);
  ctx.lineTo(cardX + cardW, stageY + stageH + 12);
  ctx.stroke();

  // 4. Collectible Ribbon Banner for Kicker inside top of stage
  const kickerText = payload.kicker.toUpperCase();
  drawRibbonBanner(ctx, W / 2, stageY + 58, kickerText, theme.ribbonBg, theme.ribbonText);

  // 5. Tactile Golden Hero Medallion (centered in illustrated stage)
  const cx = W / 2;
  const cy = stageY + 264;

  // Hard ink shadow
  ctx.beginPath();
  ctx.arc(cx, cy + 12, 138, 0, Math.PI * 2);
  ctx.fillStyle = '#231B15';
  ctx.fill();

  // Outer golden foil rim
  ctx.beginPath();
  ctx.arc(cx, cy, 138, 0, Math.PI * 2);
  ctx.fillStyle = createSafeLinearGradient(
    ctx,
    cx - 138,
    cy - 138,
    cx + 138,
    cy + 138,
    [
      [0, '#FFF1B3'],
      [0.45, '#F5CE52'],
      [1, '#C48A10'],
    ],
    '#F5CE52'
  );
  ctx.fill();
  ctx.lineWidth = 6.5;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Vibrant thematic enamel ring
  ctx.beginPath();
  ctx.arc(cx, cy, 118, 0, Math.PI * 2);
  ctx.fillStyle = payload.accentHex || theme.enamelRing;
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Inner gold fillet ring
  ctx.beginPath();
  ctx.arc(cx, cy, 102, 0, Math.PI * 2);
  ctx.fillStyle = '#F5CE52';
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Inner parchment emblem disc
  ctx.beginPath();
  ctx.arc(cx, cy, 88, 0, Math.PI * 2);
  ctx.fillStyle = '#FAF5E8';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.setLineDash([7, 7]);
  ctx.strokeStyle = '#231B15';
  ctx.stroke();
  ctx.setLineDash([]);

  drawCenterSymbol(ctx, cx, cy, payload.iconKind);

  // Metric collectible stamp overlapping the golden horizon trim
  const stampY = stageY + stageH + 6;
  ctx.save();
  ctx.font = '800 28px system-ui, -apple-system, sans-serif';
  const stampText = payload.metricBadge;
  const stampW = Math.min(Math.max(ctx.measureText(stampText).width + 64, 240), 660);
  const stampH = 54;
  const stampX = cx - stampW / 2;

  ctx.fillStyle = '#231B15';
  drawRoundedRect(ctx, stampX, stampY - stampH / 2 + 5, stampW, stampH, 27);
  ctx.fill();

  ctx.fillStyle = theme.metricBadgeBg;
  drawRoundedRect(ctx, stampX, stampY - stampH / 2, stampW, stampH, 27);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  ctx.fillStyle = theme.metricBadgeText;
  ctx.textAlign = 'center';
  ctx.fillText(stampText, cx, stampY + 10);
  ctx.restore();

  // 6. Editorial Parchment Story Area (y: 684..1210)
  drawEditorialCornerOrnaments(
    ctx,
    cardX + 26,
    stageY + stageH + 40,
    cardX + cardW - 26,
    cardY + cardH - 96,
    '#C98F14'
  );

  // Achievement Title & Subtitle (Strong dark-ink contrast on warm parchment)
  ctx.fillStyle = '#231B15';
  ctx.font = '800 50px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  const titleLines = wrapCanvasText(ctx, payload.title, W - 210, 2);
  let y = 768;
  for (const line of titleLines) {
    ctx.fillText(line, W / 2, y);
    y += 60;
  }

  ctx.fillStyle = '#4A382E';
  ctx.font = '500 28px system-ui, -apple-system, sans-serif';
  const subtitleLines = wrapCanvasText(ctx, payload.subtitle, W - 220, 3);
  y += 10;
  for (const line of subtitleLines) {
    ctx.fillText(line, W / 2, y);
    y += 40;
  }

  // 7. Explorer + Mascot Collectible Plaque (y: 1002..1168)
  const plaqueX = 96;
  const plaqueW = W - 192;
  const plaqueY = 1002;
  const plaqueH = 160;

  ctx.fillStyle = '#231B15';
  drawRoundedRect(ctx, plaqueX, plaqueY + 8, plaqueW, plaqueH, 26);
  ctx.fill();

  ctx.save();
  drawRoundedRect(ctx, plaqueX, plaqueY, plaqueW, plaqueH, 26);
  ctx.clip();
  ctx.fillStyle = '#F2EBD9';
  ctx.fillRect(plaqueX, plaqueY, plaqueW, plaqueH);
  // Subtle golden top bar inside the plaque
  ctx.fillStyle = '#F5CE52';
  ctx.fillRect(plaqueX, plaqueY, plaqueW, 12);
  ctx.restore();

  drawRoundedRect(ctx, plaqueX, plaqueY, plaqueW, plaqueH, 26);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Reader Mascot Portrait Medallion on left of plaque
  const mascotRadius = 56;
  const mascotCx = plaqueX + 82;
  const mascotCy = plaqueY + plaqueH / 2 + 4;
  drawMascotPortraitMedallion(
    ctx,
    mascotCx,
    mascotCy,
    mascotRadius,
    payload.pawnId,
    payload.playerName,
    options?.mascotImage ?? null
  );

  // Player info to the right of mascot
  const textLeftX = mascotCx + mascotRadius + 24;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#6B5648';
  ctx.font = '800 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('EXPLORADOR(A)', textLeftX, plaqueY + 62);

  ctx.fillStyle = '#231B15';
  ctx.font = '800 34px Georgia, "Times New Roman", serif';
  const clippedPlayer =
    payload.playerName.length > 18
      ? `${payload.playerName.slice(0, 17)}…`
      : payload.playerName;
  ctx.fillText(clippedPlayer, textLeftX, plaqueY + 106);

  if (payload.pawnId) {
    const pawnDef = getPawnDefinition(payload.pawnId);
    ctx.fillStyle = '#5C4C40';
    ctx.font = '600 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(pawnDef.name, textLeftX, plaqueY + 138);
  }

  // Right side: achievement date + compact metric summary
  ctx.textAlign = 'right';
  ctx.fillStyle = theme.metricBadgeBg;
  ctx.font = '800 25px system-ui, -apple-system, sans-serif';
  const compactMetric =
    payload.metricBadge.length > 22
      ? `${payload.metricBadge.slice(0, 21)}…`
      : payload.metricBadge;
  ctx.fillText(compactMetric, plaqueX + plaqueW - 30, plaqueY + 78);

  ctx.fillStyle = '#554238';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(payload.achievedDateLabel, plaqueX + plaqueW - 30, plaqueY + 118);

  // 8. High-Contrast Collectible Footer Strip
  const footerH = 74;
  const footerY = cardY + cardH - footerH;
  ctx.fillStyle = theme.footerBg;
  ctx.fillRect(cardX, footerY, cardW, footerH);

  ctx.strokeStyle = '#231B15';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cardX, footerY);
  ctx.lineTo(cardX + cardW, footerY);
  ctx.stroke();

  const host = payload.shareUrl || resolveShareUrl();
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.footerText;
  ctx.font = '800 24px system-ui, -apple-system, sans-serif';
  const footerLabel = `Lendora · ${host}`;
  ctx.fillText(footerLabel, W / 2, footerY + 46);

  const footerHalfW = Math.min(ctx.measureText(footerLabel).width / 2, 320);
  drawDiamondOrnament(ctx, W / 2 - footerHalfW - 28, footerY + 38, 6, 6, '#F5CE52', '#231B15');
  drawDiamondOrnament(ctx, W / 2 + footerHalfW + 28, footerY + 38, 6, 6, '#F5CE52', '#231B15');

  ctx.restore();

  // Final crisp inner card outline on top of all clipped layers
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();
}

/**
 * Renders the share card immediately with safe editorial fallbacks and upgrades it
 * seamlessly with the official `/images/logo-lendora.png` and reader mascot image once loaded.
 */
export async function renderCelebrationShareCardWithLogo(
  canvas: HTMLCanvasElement,
  payload: ShareCardPayload
): Promise<void> {
  renderCelebrationShareCard(canvas, payload);
  const mascotSrc = resolveMascotImageSrc(payload.pawnId, payload.pawnImageSrc);
  const [logoImage, mascotImage] = await Promise.all([
    loadLendoraLogoImage(),
    loadMascotImage(mascotSrc),
  ]);
  if (logoImage || mascotImage) {
    renderCelebrationShareCard(canvas, payload, { logoImage, mascotImage });
  }
}

export async function createShareCardPngBlob(
  payload: ShareCardPayload
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const logoImage = await loadLendoraLogoImage();
  const mascotSrc = resolveMascotImageSrc(payload.pawnId, payload.pawnImageSrc);
  const mascotImage = await loadMascotImage(mascotSrc);
  const canvas = document.createElement('canvas');
  renderCelebrationShareCard(canvas, payload, { logoImage, mascotImage });
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export function buildShareCardFileName(payload: ShareCardPayload): string {
  const slug = payload.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return `lendora-${slug || 'conquista'}.png`;
}

function triggerBlobDownload(blob: Blob, fileName: string): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return false;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } else {
    URL.revokeObjectURL(url);
  }
  return true;
}

export async function downloadShareCardPng(payload: ShareCardPayload): Promise<boolean> {
  const blob = await createShareCardPngBlob(payload);
  if (!blob) return false;
  return triggerBlobDownload(blob, buildShareCardFileName(payload));
}

export function canBrowserShareFiles(): boolean {
  if (typeof navigator === 'undefined') return false;
  return typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
}

export function canBrowserShareAny(): boolean {
  if (typeof navigator === 'undefined') return false;
  return typeof navigator.share === 'function';
}

export function getShareCardFeedbackMessage(result: ShareCardResult): string | null {
  switch (result) {
    case 'shared':
      return 'Cartão compartilhado com sucesso!';
    case 'shared_text':
      return 'Resumo e link compartilhados! Se quiser enviar a imagem, use "Baixar PNG".';
    case 'fallback_download':
      return 'Seu navegador não suporta envio direto de imagem — o PNG foi baixado para você enviar no WhatsApp/Stories.';
    case 'failed':
      return 'Não foi possível gerar o cartão neste navegador.';
    case 'cancelled':
    default:
      return null;
  }
}

export interface ShareCardNavigatorDeps {
  createBlob?: (payload: ShareCardPayload) => Promise<Blob | null>;
  downloadBlob?: (blob: Blob, fileName: string) => boolean;
  navigatorLike?: Pick<Navigator, 'share' | 'canShare'> | null;
}

function buildShareHttpsUrl(payload: ShareCardPayload): string {
  const host = (payload.shareUrl || resolveShareUrl()).trim() || 'lendora.app';
  if (/^https?:\/\//i.test(host)) {
    return host;
  }
  return `https://${host}`;
}

export async function shareCardViaNavigator(
  payload: ShareCardPayload,
  deps?: ShareCardNavigatorDeps
): Promise<ShareCardResult> {
  const createBlob = deps?.createBlob ?? createShareCardPngBlob;
  const downloadBlob = deps?.downloadBlob ?? triggerBlobDownload;
  const nav =
    deps && 'navigatorLike' in deps
      ? deps.navigatorLike
      : typeof navigator !== 'undefined'
      ? navigator
      : null;

  const fileName = buildShareCardFileName(payload);
  const shareTitle = `Lendora — ${payload.title}`;
  const shareText = `${payload.kicker}: ${payload.title} (${payload.metricBadge}) no Lendora`;
  const shareUrl = buildShareHttpsUrl(payload);

  const blob = await createBlob(payload);

  // 1. Primary path: Native system share with the generated PNG file
  if (
    blob &&
    nav &&
    typeof nav.share === 'function' &&
    typeof nav.canShare === 'function' &&
    typeof File !== 'undefined'
  ) {
    try {
      const file = new File([blob], fileName, { type: 'image/png' });
      const fileShareData: ShareData = {
        title: shareTitle,
        text: shareText,
        files: [file],
      };
      if (nav.canShare(fileShareData)) {
        await nav.share(fileShareData);
        return 'shared';
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to text/URL share or PNG download
    }
  }

  // 2. Secondary path: Native share of text + URL when file sharing is unsupported
  if (nav && typeof nav.share === 'function') {
    try {
      const textShareData: ShareData = {
        title: shareTitle,
        text: shareText,
        url: shareUrl,
      };
      const canShareText =
        typeof nav.canShare === 'function'
          ? (() => {
              try {
                return nav.canShare(textShareData);
              } catch {
                return true;
              }
            })()
          : true;

      if (canShareText) {
        await nav.share(textShareData);
        return 'shared_text';
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to PNG download fallback
    }
  }

  // 3. Final fallback: Download PNG directly so the reader can send it manually
  if (!blob) {
    return 'failed';
  }
  const downloaded = downloadBlob(blob, fileName);
  return downloaded ? 'fallback_download' : 'failed';
}
