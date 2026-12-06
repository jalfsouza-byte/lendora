import type { PawnColorCosmeticId } from '@/src/types/coins';
import type { PawnId } from '@/src/types/game';

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

interface HslColor {
  h: number; // 0..360
  s: number; // 0..1
  l: number; // 0..1
}

export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const delta = max - min;
  const l = (max + min) / 2;

  if (delta === 0) {
    return { h: 0, s: 0, l };
  }

  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h = 0;
  if (max === rf) {
    h = ((gf - bf) / delta + (gf < bf ? 6 : 0)) * 60;
  } else if (max === gf) {
    h = ((bf - rf) / delta + 2) * 60;
  } else {
    h = ((rf - gf) / delta + 4) * 60;
  }

  return { h: (h + 360) % 360, s, l };
}

export function hslToRgb(h: number, s: number, l: number): RgbColor {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const lig = Math.max(0, Math.min(1, l));

  if (sat === 0) {
    const v = Math.round(lig * 255);
    return { r: v, g: v, b: v };
  }

  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
  const p = 2 * lig - q;
  const hue2rgb = (tInput: number) => {
    let t = tInput;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  const hk = hue / 360;
  return {
    r: Math.round(hue2rgb(hk + 1 / 3) * 255),
    g: Math.round(hue2rgb(hk) * 255),
    b: Math.round(hue2rgb(hk - 1 / 3) * 255),
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function bandWeight(
  value: number,
  lowOuter: number,
  lowInner: number,
  highInner: number,
  highOuter: number
): number {
  const rising = smoothstep(lowOuter, lowInner, value);
  const falling = 1 - smoothstep(highInner, highOuter, value);
  return clamp01(rising * falling);
}

function mixRgb(
  r0: number,
  g0: number,
  b0: number,
  target: RgbColor,
  weight: number
): [number, number, number] {
  const w = clamp01(weight);
  if (w <= 0.001) return [r0, g0, b0];
  return [
    Math.round(r0 + (target.r - r0) * w),
    Math.round(g0 + (target.g - g0) * w),
    Math.round(b0 + (target.b - b0) * w),
  ];
}

/**
 * Pure, pixel-level selective color remapper calibrated to each Lendora mascot.
 * Alters ONLY the approved fur / skin / shell / metallic finish color while
 * preserving dark outlines (#201810), eyes, beak/snout, rosy cheeks, cream muzzles,
 * glasses, and all other illustration traits.
 */
export function remapPixelForPawnVariant(
  r: number,
  g: number,
  b: number,
  pawnId: PawnId,
  activeVariants: readonly PawnColorCosmeticId[]
): [number, number, number] {
  if (!activeVariants || activeVariants.length === 0) {
    return [r, g, b];
  }

  // Evaluate original pixel HSL ONCE so multiple variants on Wolf/Turtle never interfere
  const { h, s, l } = rgbToHsl(r, g, b);

  // Never alter dark ink outlines or pupils (outline is ~l=0.09, pure white eyes ~l=0.97)
  if (l <= 0.13 || l >= 0.94) {
    return [r, g, b];
  }

  // ---------------------------------------------------------------------------
  // 1. CORUJA ERUDITA: brown feathers rgb(136,80,56) hsl(18°,42%,38%) -> gray or pink
  //    Preserves dark outline (l=9%), white eyes (s=0%), cream face (h=40°, l=80%), yellow beak (h=45°, l=63%)
  // ---------------------------------------------------------------------------
  if (pawnId === 'owl') {
    const isGray = activeVariants.includes('pawn_color_owl_gray');
    const isPink = activeVariants.includes('pawn_color_owl_pink');
    if (!isGray && !isPink) return [r, g, b];

    const wHue = bandWeight(h, 4, 10, 27, 34);
    const wSat = smoothstep(0.14, 0.25, s);
    const wLig = bandWeight(l, 0.13, 0.2, 0.5, 0.6);
    const weight = wHue * wSat * wLig;
    if (weight <= 0.01) return [r, g, b];

    const lumScale = clamp01(l / 0.38);
    if (isGray) {
      const target = hslToRgb(215, 0.09, clamp01(0.52 * lumScale));
      return mixRgb(r, g, b, target, weight);
    }
    const target = hslToRgb(342, 0.48, clamp01(0.62 * lumScale));
    return mixRgb(r, g, b, target, weight);
  }

  // ---------------------------------------------------------------------------
  // 2. RAPOSA CARTÓGRAFA: orange fur rgb(216,104,56) hsl(18°,67%,53%) -> yellow or pink
  //    Preserves outline (l=9%), cream muzzle (h=48°, l=89%), light peach inner ears (h=22°, l=77%)
  // ---------------------------------------------------------------------------
  if (pawnId === 'fox') {
    const isYellow = activeVariants.includes('pawn_color_fox_yellow');
    const isPink = activeVariants.includes('pawn_color_fox_pink');
    if (!isYellow && !isPink) return [r, g, b];

    const wHue = bandWeight(h, 5, 11, 29, 36);
    const wSat = smoothstep(0.28, 0.42, s);
    const wLig = bandWeight(l, 0.14, 0.22, 0.64, 0.71);
    const weight = wHue * wSat * wLig;
    if (weight <= 0.01) return [r, g, b];

    const lumScale = clamp01(l / 0.53);
    if (isYellow) {
      const target = hslToRgb(44, 0.78, clamp01(0.56 * lumScale));
      return mixRgb(r, g, b, target, weight);
    }
    const target = hslToRgb(341, 0.62, clamp01(0.66 * lumScale));
    return mixRgb(r, g, b, target, weight);
  }

  // ---------------------------------------------------------------------------
  // 3. GATO ARQUIVISTA: slate-gray fur rgb(96,112,136) hsl(216°,17%,45%) -> orange or black
  //    Preserves outline/whiskers (l=9%), pink inner ears & nose (h=8°, s=51%, l=75%), pale muzzle (h=120°, l=83%)
  // ---------------------------------------------------------------------------
  if (pawnId === 'cat') {
    const isOrange = activeVariants.includes('pawn_color_cat_orange');
    const isBlack = activeVariants.includes('pawn_color_cat_black');
    if (!isOrange && !isBlack) return [r, g, b];

    const wHue = bandWeight(h, 180, 196, 245, 265);
    const wSat = smoothstep(0.03, 0.08, s);
    const wLig = bandWeight(l, 0.16, 0.23, 0.62, 0.72);
    const weight = wHue * wSat * wLig;
    if (weight <= 0.01) return [r, g, b];

    const lumScale = clamp01(l / 0.45);
    if (isOrange) {
      const target = hslToRgb(27, 0.72, clamp01(0.56 * lumScale));
      return mixRgb(r, g, b, target, weight);
    }
    // Rich velvety editorial black (kept subtly distinct from #201810 outline so eyes/whiskers remain crystal clear)
    const target = hslToRgb(240, 0.06, clamp01(0.24 * lumScale));
    return mixRgb(r, g, b, target, weight);
  }

  // ---------------------------------------------------------------------------
  // 4. SAPO CRONISTA: green skin rgb(96,152,88) hsl(113°,27%,47%) & light green chin hsl(87°,40%,64%) -> yellow or lilac
  //    Preserves outline/smile (l=9%), white eyes (s=0%, l=97%), coral rosy cheeks (h=11°, s=59%, l=71%)
  // ---------------------------------------------------------------------------
  if (pawnId === 'frog') {
    const isYellow = activeVariants.includes('pawn_color_frog_yellow');
    const isLilac = activeVariants.includes('pawn_color_frog_lilac');
    if (!isYellow && !isLilac) return [r, g, b];

    const wHue = bandWeight(h, 62, 74, 145, 160);
    const wSat = smoothstep(0.12, 0.2, s);
    const wLig = bandWeight(l, 0.14, 0.2, 0.78, 0.86);
    const weight = wHue * wSat * wLig;
    if (weight <= 0.01) return [r, g, b];

    if (isYellow) {
      // Maintain exact natural 2-tone contrast between main green (l=0.47) and chin (l=0.64)
      const targetL = clamp01(l + 0.1);
      const targetS = clamp01(s + 0.38);
      const target = hslToRgb(47, targetS, targetL);
      return mixRgb(r, g, b, target, weight);
    }
    const targetL = clamp01(l + 0.14);
    const targetS = clamp01(s + 0.15);
    const target = hslToRgb(276, targetS, targetL);
    return mixRgb(r, g, b, target, weight);
  }

  // ---------------------------------------------------------------------------
  // 5. LOBO ENCADERNADOR (Premium):
  //    - pawn_color_wolf_rose_gold: shifts ONLY golden metallic accents (h=36..58°, s>=40%) -> rose gold
  //    - pawn_color_wolf_gray_fur: shifts ONLY brown fur (h=8..33°, l=16..56%) -> crisp silver gray
  //    Preserves dark outline, eyes, cream snout/cheeks, and non-targeted finish/fur.
  // ---------------------------------------------------------------------------
  if (pawnId === 'wolf') {
    const hasRoseGold = activeVariants.includes('pawn_color_wolf_rose_gold');
    const hasGrayFur = activeVariants.includes('pawn_color_wolf_gray_fur');

    if (hasRoseGold) {
      const wGoldHue = bandWeight(h, 34, 39, 55, 62);
      const wGoldSat = smoothstep(0.36, 0.5, s);
      const wGoldLig = bandWeight(l, 0.26, 0.34, 0.78, 0.86);
      const wGold = wGoldHue * wGoldSat * wGoldLig;
      if (wGold > 0.01) {
        const target = hslToRgb(354, clamp01(s * 0.72), clamp01(l * 1.06));
        return mixRgb(r, g, b, target, wGold);
      }
    }

    if (hasGrayFur) {
      const wBrownHue = bandWeight(h, 6, 12, 30, 35);
      const wBrownSat = bandWeight(s, 0.12, 0.18, 0.58, 0.7);
      const wBrownLig = bandWeight(l, 0.15, 0.22, 0.54, 0.62);
      const wBrown = wBrownHue * wBrownSat * wBrownLig;
      if (wBrown > 0.01) {
        const lumScale = clamp01(l / 0.42);
        const target = hslToRgb(215, 0.07, clamp01(0.54 * lumScale));
        return mixRgb(r, g, b, target, wBrown);
      }
    }

    return [r, g, b];
  }

  // ---------------------------------------------------------------------------
  // 6. TARTARUGA ASTRÔNOMA (Premium):
  //    - pawn_color_turtle_rose_gold: shifts ONLY golden metallic trim (h=36..58°, s>=40%) -> rose gold
  //    - pawn_color_turtle_yellow_shell: shifts ONLY blue shell (h=190..255°, s>=22%) -> warm amber yellow
  //    Preserves dark outline, eyes, green turtle skin, and non-targeted finish/shell.
  // ---------------------------------------------------------------------------
  if (pawnId === 'turtle') {
    const hasRoseGold = activeVariants.includes('pawn_color_turtle_rose_gold');
    const hasYellowShell = activeVariants.includes(
      'pawn_color_turtle_yellow_shell'
    );

    if (hasRoseGold) {
      const wGoldHue = bandWeight(h, 34, 39, 55, 62);
      const wGoldSat = smoothstep(0.36, 0.5, s);
      const wGoldLig = bandWeight(l, 0.26, 0.34, 0.8, 0.88);
      const wGold = wGoldHue * wGoldSat * wGoldLig;
      if (wGold > 0.01) {
        const target = hslToRgb(354, clamp01(s * 0.72), clamp01(l * 1.04));
        return mixRgb(r, g, b, target, wGold);
      }
    }

    if (hasYellowShell) {
      const wBlueHue = bandWeight(h, 185, 198, 248, 262);
      const wBlueSat = smoothstep(0.2, 0.32, s);
      const wBlueLig = bandWeight(l, 0.16, 0.24, 0.68, 0.78);
      const wBlue = wBlueHue * wBlueSat * wBlueLig;
      if (wBlue > 0.01) {
        const target = hslToRgb(45, clamp01(s * 0.95), clamp01(l + 0.1));
        return mixRgb(r, g, b, target, wBlue);
      }
    }

    return [r, g, b];
  }

  return [r, g, b];
}

/**
 * Exact SVG fallback palette resolver for Wolf & Turtle when PNG files are absent.
 */
export function getPremiumFallbackSvgPalette(
  pawnId: 'wolf' | 'turtle',
  activeVariants: readonly PawnColorCosmeticId[] = []
): {
  wolfFur: string;
  wolfGoldPrimary: string;
  wolfGoldDark: string;
  turtleShell: string;
  turtleGold: string;
} {
  const wolfGray =
    pawnId === 'wolf' && activeVariants.includes('pawn_color_wolf_gray_fur');
  const wolfRoseGold =
    pawnId === 'wolf' && activeVariants.includes('pawn_color_wolf_rose_gold');
  const turtleYellowShell =
    pawnId === 'turtle' &&
    activeVariants.includes('pawn_color_turtle_yellow_shell');
  const turtleRoseGold =
    pawnId === 'turtle' &&
    activeVariants.includes('pawn_color_turtle_rose_gold');

  return {
    wolfFur: wolfGray ? '#858B94' : '#6E5A4B',
    wolfGoldPrimary: wolfRoseGold ? '#DF9E9B' : '#D9910F',
    wolfGoldDark: wolfRoseGold ? '#B86E72' : '#B47608',
    turtleShell: turtleYellowShell ? '#DFB332' : '#1C56D9',
    turtleGold: turtleRoseGold ? '#E5A6A2' : '#F5CE52',
  };
}

// =============================================================================
// Browser Canvas Cache + Persistent localStorage LRU (0ms synchronous hydration
// on reload — eliminates temporary flash of uncolored default mascot PNG)
// =============================================================================

const RECOLOR_STORAGE_KEY = 'aventura_entre_paginas:mascot_recolor_cache_v1';
const RECOLOR_STORAGE_MAX_ENTRIES = 6;

const recolorDataUrlCache = new Map<string, string>();
const recolorInFlight = new Map<string, Promise<string>>();

interface PersistedRecolorCacheEntry {
  key: string;
  dataUrl: string;
  ts: number;
}

function readPersistedRecolorEntries(): PersistedRecolorCacheEntry[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return [];
  }
  try {
    const raw = localStorage.getItem(RECOLOR_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PersistedRecolorCacheEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.key === 'string' &&
        typeof item.dataUrl === 'string' &&
        item.dataUrl.startsWith('data:image/') &&
        typeof item.ts === 'number'
    );
  } catch {
    return [];
  }
}

function readPersistedRecolorDataUrl(cacheKey: string): string | null {
  const entries = readPersistedRecolorEntries();
  const match = entries.find((item) => item.key === cacheKey);
  return match ? match.dataUrl : null;
}

function writePersistedRecolorDataUrl(cacheKey: string, dataUrl: string): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return;
  }
  if (!dataUrl.startsWith('data:image/')) return;
  try {
    const existing = readPersistedRecolorEntries().filter(
      (item) => item.key !== cacheKey
    );
    const next: PersistedRecolorCacheEntry[] = [
      { key: cacheKey, dataUrl, ts: Date.now() },
      ...existing,
    ].slice(0, RECOLOR_STORAGE_MAX_ENTRIES);

    // Gracefully shed oldest entries if localStorage quota is tight
    for (let limit = next.length; limit >= 1; limit -= 1) {
      try {
        localStorage.setItem(
          RECOLOR_STORAGE_KEY,
          JSON.stringify(next.slice(0, limit))
        );
        return;
      } catch {
        // retry with fewer cached entries
      }
    }
  } catch {
    // ignore storage restrictions
  }
}

export function clearRecolorCachesForTesting(): void {
  recolorDataUrlCache.clear();
  recolorInFlight.clear();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(RECOLOR_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function getRecolorCacheKey(
  imageSrc: string,
  pawnId: PawnId,
  activeVariants: readonly PawnColorCosmeticId[]
): string {
  const sorted = [...activeVariants].sort().join(',');
  return `${imageSrc}|${pawnId}|${sorted}`;
}

export function getCachedRecoloredMascotSrc(
  imageSrc: string,
  pawnId: PawnId,
  activeVariants: readonly PawnColorCosmeticId[]
): string | null {
  if (!activeVariants || activeVariants.length === 0) return imageSrc;
  const cacheKey = getRecolorCacheKey(imageSrc, pawnId, activeVariants);
  const memHit = recolorDataUrlCache.get(cacheKey);
  if (memHit) return memHit;

  const persistedHit = readPersistedRecolorDataUrl(cacheKey);
  if (persistedHit) {
    recolorDataUrlCache.set(cacheKey, persistedHit);
    return persistedHit;
  }
  return null;
}

export function seedRecoloredMascotCache(
  imageSrc: string,
  pawnId: PawnId,
  activeVariants: readonly PawnColorCosmeticId[],
  dataUrl: string
): void {
  if (!activeVariants || activeVariants.length === 0) return;
  const cacheKey = getRecolorCacheKey(imageSrc, pawnId, activeVariants);
  recolorDataUrlCache.set(cacheKey, dataUrl);
  writePersistedRecolorDataUrl(cacheKey, dataUrl);
}

export function recolorMascotImageDataUrl(
  imageSrc: string,
  pawnId: PawnId,
  activeVariants: readonly PawnColorCosmeticId[]
): Promise<string> {
  if (!activeVariants || activeVariants.length === 0) {
    return Promise.resolve(imageSrc);
  }
  const cacheKey = getRecolorCacheKey(imageSrc, pawnId, activeVariants);
  const cached = getCachedRecoloredMascotSrc(imageSrc, pawnId, activeVariants);
  if (cached) return Promise.resolve(cached);

  const pending = recolorInFlight.get(cacheKey);
  if (pending) return pending;

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(imageSrc);
  }

  const task = new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        // Render at up to 280px for crisp Retina avatars with instant <5ms pixel processing & compact localStorage footprint
        const maxDim = 280;
        const scale = Math.min(
          1,
          maxDim / Math.max(img.naturalWidth || maxDim, img.naturalHeight || maxDim)
        );
        const w = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(imageSrc);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;

        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 8) continue;
          const [nr, ng, nb] = remapPixelForPawnVariant(
            data[i],
            data[i + 1],
            data[i + 2],
            pawnId,
            activeVariants
          );
          data[i] = nr;
          data[i + 1] = ng;
          data[i + 2] = nb;
        }

        ctx.putImageData(imageData, 0, 0);
        const dataUrl = canvas.toDataURL('image/png');
        recolorDataUrlCache.set(cacheKey, dataUrl);
        writePersistedRecolorDataUrl(cacheKey, dataUrl);
        resolve(dataUrl);
      } catch {
        resolve(imageSrc);
      } finally {
        recolorInFlight.delete(cacheKey);
      }
    };
    img.onerror = (err) => {
      recolorInFlight.delete(cacheKey);
      reject(err);
    };
    img.src = imageSrc;
  });

  recolorInFlight.set(cacheKey, task);
  return task;
}

export function preloadRecoloredMascot(
  imageSrc: string,
  pawnId: PawnId,
  activeVariants: readonly PawnColorCosmeticId[]
): void {
  if (!activeVariants || activeVariants.length === 0) return;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (getCachedRecoloredMascotSrc(imageSrc, pawnId, activeVariants)) return;
  void recolorMascotImageDataUrl(imageSrc, pawnId, activeVariants).catch(() => {});
}

