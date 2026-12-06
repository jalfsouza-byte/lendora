import type { CelebrationEvent } from './celebrationEngine';

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1350;
export const SHARE_CARD_LOGO_SRC = '/images/logo-lendora.png';

const DEFAULT_LOGO_ASPECT_RATIO = 1070 / 415;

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
}

let cachedLogoSrc: string | null = null;
let cachedLogoImage: HTMLImageElement | null = null;
let pendingLogoLoad: Promise<HTMLImageElement | null> | null = null;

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

export function buildShareCardPayloadFromEvent(event: CelebrationEvent): ShareCardPayload {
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
  innerRadius: number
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
  ctx.fillStyle = '#F5CE52';
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();
  ctx.restore();
}

function drawEditorialCornerOrnaments(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  right: number,
  bottom: number
) {
  const len = 26;
  ctx.save();
  ctx.strokeStyle = '#B47608';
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
  }
  ctx.restore();
}

function drawFallbackBrandMark(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  // Golden circular book emblem matching official Lendora brand mark
  const emblemX = cx - 142;
  ctx.beginPath();
  ctx.arc(emblemX, cy, 34, 0, Math.PI * 2);
  ctx.fillStyle = '#F5CE52';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Minimal open book stroke inside emblem
  ctx.beginPath();
  ctx.moveTo(emblemX, cy - 11);
  ctx.quadraticCurveTo(emblemX - 10, cy - 16, emblemX - 19, cy - 11);
  ctx.lineTo(emblemX - 19, cy + 12);
  ctx.quadraticCurveTo(emblemX - 10, cy + 7, emblemX, cy + 12);
  ctx.quadraticCurveTo(emblemX + 10, cy + 7, emblemX + 19, cy + 12);
  ctx.lineTo(emblemX + 19, cy - 11);
  ctx.quadraticCurveTo(emblemX + 10, cy - 16, emblemX, cy - 11);
  ctx.moveTo(emblemX, cy - 11);
  ctx.lineTo(emblemX, cy + 12);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Official serif wordmark + terracotta period accent
  ctx.fillStyle = '#231B15';
  ctx.font = '800 64px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'left';
  ctx.fillText('Lendora', emblemX + 48, cy + 21);

  const wordWidth = ctx.measureText('Lendora').width;
  ctx.beginPath();
  ctx.arc(emblemX + 48 + wordWidth + 14, cy + 13, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#D63B27';
  ctx.fill();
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
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (iconKind) {
    case 'flame': {
      ctx.beginPath();
      ctx.moveTo(0, -68);
      ctx.bezierCurveTo(42, -26, 56, 12, 42, 46);
      ctx.bezierCurveTo(30, 68, -30, 68, -42, 46);
      ctx.bezierCurveTo(-56, 14, -34, -18, -16, -34);
      ctx.bezierCurveTo(-18, -12, -6, -8, 0, -68);
      ctx.closePath();
      ctx.fillStyle = '#D63B27';
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.bezierCurveTo(18, 6, 22, 26, 14, 42);
      ctx.bezierCurveTo(6, 52, -6, 52, -14, 42);
      ctx.bezierCurveTo(-22, 26, -16, 8, 0, -14);
      ctx.closePath();
      ctx.fillStyle = '#F5CE52';
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'book': {
      ctx.fillStyle = '#FAF5E8';
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.quadraticCurveTo(-32, -48, -64, -34);
      ctx.lineTo(-64, 42);
      ctx.quadraticCurveTo(-32, 28, 0, 42);
      ctx.quadraticCurveTo(32, 28, 64, 42);
      ctx.lineTo(64, -34);
      ctx.quadraticCurveTo(32, -48, 0, -34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(0, 42);
      ctx.stroke();
      break;
    }

    case 'crown': {
      ctx.beginPath();
      ctx.moveTo(-58, 36);
      ctx.lineTo(-64, -22);
      ctx.lineTo(-26, 6);
      ctx.lineTo(0, -44);
      ctx.lineTo(26, 6);
      ctx.lineTo(64, -22);
      ctx.lineTo(58, 36);
      ctx.closePath();
      ctx.fillStyle = '#F5CE52';
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'compass': {
      ctx.beginPath();
      ctx.arc(0, 0, 56, 0, Math.PI * 2);
      ctx.fillStyle = '#FAF5E8';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -42);
      ctx.lineTo(14, 0);
      ctx.lineTo(0, 42);
      ctx.lineTo(-14, 0);
      ctx.closePath();
      ctx.fillStyle = '#D63B27';
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const radius = i % 2 === 0 ? 58 : 26;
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
      ctx.arc(-28, 0, 26, 0, Math.PI * 2);
      ctx.fillStyle = '#F5CE52';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-2, 0);
      ctx.lineTo(58, 0);
      ctx.moveTo(36, 0);
      ctx.lineTo(36, 22);
      ctx.moveTo(54, 0);
      ctx.lineTo(54, 18);
      ctx.stroke();
      break;
    }

    case 'grid': {
      ctx.fillStyle = '#FAF5E8';
      drawRoundedRect(ctx, -46, -46, 92, 92, 12);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-46, 0);
      ctx.lineTo(46, 0);
      ctx.moveTo(0, -46);
      ctx.lineTo(0, 46);
      ctx.stroke();
      ctx.fillStyle = '#F5CE52';
      ctx.fillRect(-40, -40, 34, 34);
      ctx.fillRect(6, 6, 34, 34);
      break;
    }

    case 'scroll': {
      ctx.fillStyle = '#FAF5E8';
      drawRoundedRect(ctx, -42, -52, 84, 104, 12);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-22, -22);
      ctx.lineTo(22, -22);
      ctx.moveTo(-22, 0);
      ctx.lineTo(22, 0);
      ctx.moveTo(-22, 22);
      ctx.lineTo(12, 22);
      ctx.stroke();
      break;
    }

    case 'lantern':
    case 'trophy':
    default: {
      ctx.beginPath();
      ctx.moveTo(-36, -46);
      ctx.lineTo(36, -46);
      ctx.lineTo(26, 6);
      ctx.quadraticCurveTo(0, 28, -26, 6);
      ctx.closePath();
      ctx.fillStyle = '#F5CE52';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 18);
      ctx.lineTo(0, 44);
      ctx.moveTo(-26, 44);
      ctx.lineTo(26, 44);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

/**
 * Renders a golden editorial Lendora share card onto a 1080x1350 HTML5 Canvas.
 * Displays the official Lendora logo (`/images/logo-lendora.png`) when provided,
 * falling back cleanly to the matching editorial wordmark without external cost.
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

  // 1. Warm archival parchment outer bleed
  ctx.fillStyle = '#FAF5E8';
  ctx.fillRect(0, 0, W, H);

  // Ceremonial metallic-gold outer border mat (#F5CE52 + warm brass sheen)
  ctx.fillStyle = createSafeLinearGradient(
    ctx,
    30,
    30,
    W - 30,
    H - 30,
    [
      [0, '#FBE28A'],
      [0.45, '#F5CE52'],
      [1, '#DDA824'],
    ],
    '#F5CE52'
  );
  drawRoundedRect(ctx, 30, 30, W - 60, H - 60, 44);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Subtle inset antique-gold bevel rule
  drawRoundedRect(ctx, 44, 44, W - 88, H - 88, 36);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#B47608';
  ctx.stroke();

  // Inner cream editorial card
  ctx.fillStyle = '#FAF5E8';
  drawRoundedRect(ctx, 64, 64, W - 128, H - 128, 30);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Refined inner golden editorial frame line + corner flourishes
  drawRoundedRect(ctx, 82, 286, W - 164, H - 368, 22);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#D9A726';
  ctx.stroke();

  // 2. Luminous Golden Editorial Header with Official Lendora Logo
  ctx.save();
  drawRoundedRect(ctx, 64, 64, W - 128, 206, 30);
  ctx.clip();

  ctx.fillStyle = createSafeLinearGradient(
    ctx,
    64,
    64,
    64,
    270,
    [
      [0, '#FFFDF5'],
      [0.65, '#FAF0CE'],
      [1, '#F6E2A2'],
    ],
    '#FAF5E8'
  );
  ctx.fillRect(64, 64, W - 128, 206);

  // Top golden foil crown strip
  ctx.fillStyle = '#F5CE52';
  ctx.fillRect(64, 64, W - 128, 16);

  // Bottom golden foil trim above divider
  ctx.fillStyle = '#F5CE52';
  ctx.fillRect(64, 252, W - 128, 14);
  ctx.restore();

  // Crisp ink rule below top gold strip & header divider
  ctx.strokeStyle = '#231B15';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(64, 80);
  ctx.lineTo(W - 64, 80);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 268);
  ctx.lineTo(W - 64, 268);
  ctx.stroke();

  // Official Logo (or clean Lendora brand fallback — never generic text)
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
    const maxW = 430;
    const maxH = 138;
    let drawW = maxW;
    let drawH = drawW / aspect;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * aspect;
    }
    const drawX = Math.round((W - drawW) / 2);
    const drawY = Math.round(168 - drawH / 2);
    ctx.drawImage(logoImage, drawX, drawY, drawW, drawH);
  } else {
    drawFallbackBrandMark(ctx, W / 2, 168);
  }

  // Editorial brass corner brackets inside the parchment body
  drawEditorialCornerOrnaments(ctx, 102, 306, W - 102, H - 104);

  // 3. Kicker with Subtle Golden Flanking Rules
  const kickerText = payload.kicker.toUpperCase();
  ctx.fillStyle = payload.accentHex || '#145338';
  ctx.font = '800 30px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(kickerText, W / 2, 348);

  const kickerHalfW = Math.min(ctx.measureText(kickerText).width / 2, 300);
  ctx.strokeStyle = '#D9A726';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W / 2 - kickerHalfW - 68, 338);
  ctx.lineTo(W / 2 - kickerHalfW - 20, 338);
  ctx.moveTo(W / 2 + kickerHalfW + 20, 338);
  ctx.lineTo(W / 2 + kickerHalfW + 68, 338);
  ctx.stroke();

  // 4. Tactile Golden Center Medallion
  const cx = W / 2;
  const cy = 538;

  // Soft golden aura disc behind medallion
  ctx.beginPath();
  ctx.arc(cx, cy, 174, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(245, 206, 82, 0.22)';
  ctx.fill();

  // Symmetrical golden editorial stars flanking the medallion
  drawFourPointSpark(ctx, cx - 216, cy - 6, 22, 8);
  drawFourPointSpark(ctx, cx + 216, cy - 6, 22, 8);

  // Hard ink shadow
  ctx.beginPath();
  ctx.arc(cx, cy + 12, 152, 0, Math.PI * 2);
  ctx.fillStyle = '#231B15';
  ctx.fill();

  // Outer golden foil rim
  ctx.beginPath();
  ctx.arc(cx, cy, 152, 0, Math.PI * 2);
  ctx.fillStyle = createSafeLinearGradient(
    ctx,
    cx - 152,
    cy - 152,
    cx + 152,
    cy + 152,
    [
      [0, '#FBE28A'],
      [0.5, '#F5CE52'],
      [1, '#C98F14'],
    ],
    '#F5CE52'
  );
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Accent enamel ring
  ctx.beginPath();
  ctx.arc(cx, cy, 132, 0, Math.PI * 2);
  ctx.fillStyle = payload.accentHex || '#145338';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Inner gold fillet ring
  ctx.beginPath();
  ctx.arc(cx, cy, 114, 0, Math.PI * 2);
  ctx.fillStyle = '#F5CE52';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  // Inner parchment disc
  ctx.beginPath();
  ctx.arc(cx, cy, 96, 0, Math.PI * 2);
  ctx.fillStyle = '#FAF5E8';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle = '#231B15';
  ctx.stroke();
  ctx.setLineDash([]);

  drawCenterSymbol(ctx, cx, cy, payload.iconKind);

  // 5. Achievement Title & Subtitle (High-contrast ink on warm parchment)
  ctx.fillStyle = '#231B15';
  ctx.font = '800 54px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  const titleLines = wrapCanvasText(ctx, payload.title, W - 220, 2);
  let y = 776;
  for (const line of titleLines) {
    ctx.fillText(line, W / 2, y);
    y += 66;
  }

  ctx.fillStyle = '#554238';
  ctx.font = '500 30px system-ui, -apple-system, sans-serif';
  const subtitleLines = wrapCanvasText(ctx, payload.subtitle, W - 240, 3);
  y += 14;
  for (const line of subtitleLines) {
    ctx.fillText(line, W / 2, y);
    y += 42;
  }

  // 6. Golden-Accented Player & Metric Plaque
  const plaqueY = 1020;
  const plaqueH = 136;
  ctx.fillStyle = '#231B15';
  drawRoundedRect(ctx, 124, plaqueY + 8, W - 248, plaqueH, 24);
  ctx.fill();

  ctx.save();
  drawRoundedRect(ctx, 124, plaqueY, W - 248, plaqueH, 24);
  ctx.clip();
  ctx.fillStyle = '#F2EBD9';
  ctx.fillRect(124, plaqueY, W - 248, plaqueH);
  // Subtle golden top bar inside the plaque
  ctx.fillStyle = '#F5CE52';
  ctx.fillRect(124, plaqueY, W - 248, 12);
  ctx.restore();

  drawRoundedRect(ctx, 124, plaqueY, W - 248, plaqueH, 24);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#231B15';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#6B5648';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('EXPLORADOR(A)', 164, plaqueY + 54);

  ctx.fillStyle = '#231B15';
  ctx.font = '800 34px Georgia, "Times New Roman", serif';
  const clippedPlayer =
    payload.playerName.length > 22
      ? `${payload.playerName.slice(0, 21)}…`
      : payload.playerName;
  ctx.fillText(clippedPlayer, 164, plaqueY + 102);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#145338';
  ctx.font = '800 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(payload.metricBadge, W - 164, plaqueY + 64);

  ctx.fillStyle = '#554238';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(payload.achievedDateLabel, W - 164, plaqueY + 104);

  // 7. Footer Attribution
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5C4C40';
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  const host = payload.shareUrl || resolveShareUrl();
  ctx.fillText(`Lendora · ${host}`, W / 2, H - 102);
}

/**
 * Renders the share card immediately with fallback branding and upgrades it
 * seamlessly with the official `/images/logo-lendora.png` once loaded.
 */
export async function renderCelebrationShareCardWithLogo(
  canvas: HTMLCanvasElement,
  payload: ShareCardPayload
): Promise<void> {
  renderCelebrationShareCard(canvas, payload);
  const logoImage = await loadLendoraLogoImage();
  if (logoImage) {
    renderCelebrationShareCard(canvas, payload, { logoImage });
  }
}

export async function createShareCardPngBlob(
  payload: ShareCardPayload
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const logoImage = await loadLendoraLogoImage();
  const canvas = document.createElement('canvas');
  renderCelebrationShareCard(canvas, payload, { logoImage });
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

export async function downloadShareCardPng(payload: ShareCardPayload): Promise<boolean> {
  const blob = await createShareCardPngBlob(payload);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = buildShareCardFileName(payload);
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function canBrowserShareFiles(): boolean {
  if (typeof navigator === 'undefined') return false;
  return typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
}

export async function shareCardViaNavigator(
  payload: ShareCardPayload
): Promise<'shared' | 'fallback_download' | 'cancelled'> {
  const blob = await createShareCardPngBlob(payload);
  if (!blob) return 'fallback_download';

  const fileName = buildShareCardFileName(payload);
  const file = new File([blob], fileName, { type: 'image/png' });

  if (canBrowserShareFiles()) {
    try {
      const shareData: ShareData = {
        title: `Lendora — ${payload.title}`,
        text: `${payload.title} · ${payload.metricBadge} no Lendora`,
        files: [file],
      };
      if (navigator.canShare(shareData)) {
        await navigator.share(shareData);
        return 'shared';
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'fallback_download';
}
