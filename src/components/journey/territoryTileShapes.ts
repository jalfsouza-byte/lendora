export type TerritoryTileShapeId =
  | 'leaf_stone'
  | 'scroll_crest'
  | 'compass_hexagon'
  | 'royal_seal';

export type TerritoryTileVariantId =
  | 'leaf_stone_canopy'
  | 'leaf_stone_pebble'
  | 'leaf_stone_acorn'
  | 'scroll_crest_shield'
  | 'scroll_crest_tablet'
  | 'scroll_crest_folio'
  | 'compass_hexagon_upright'
  | 'compass_hexagon_horizon'
  | 'compass_hexagon_octant'
  | 'royal_seal_rosette'
  | 'royal_seal_medallion'
  | 'royal_seal_crown';

export type TrailTileRole = 'current' | 'normal' | 'special' | 'gate';

export type TrailTileScaleTier = 'compact' | 'standard' | 'accent';

export type TrailTileToneState = 'traversed' | 'unlocked' | 'locked';

export interface TerritoryTileShapeSpec {
  territoryId: 1 | 2 | 3 | 4;
  shapeId: TerritoryTileShapeId;
  variantId: TerritoryTileVariantId;
  label: string;
  /** Primary silhouette in 0 0 64 64 coordinate space (centered at 32, 32). */
  outerPath: string;
  /** Subtle inner bevel/stamp hairline in 0 0 64 64 coordinate space. */
  innerDetailPath: string;
  /** Matching outer dashed halo path for the upcoming "Próxima" tile. */
  nextHaloPath: string;
}

export interface TerritoryTileToneSpec {
  toneId: string;
  traversedBg: string;
  traversedRing: string;
  traversedText: string;
  unlockedBg: string;
  unlockedRing: string;
  unlockedText: string;
  lockedBg: string;
  lockedRing: string;
  lockedText: string;
}

export interface TrailTileSizeSpec {
  role: TrailTileRole;
  /** Interactive button bounding box in px (keeps comfortable mobile/desktop tap targets). */
  hitPx: number;
  /** Visual rendered SVG token size in px (sleeker than legacy 54/60/64/46 circles). */
  visualPx: number;
  /** Tailwind dimension utility applied to the interactive <button>. */
  hitClassName: string;
  /** Tailwind dimension utility applied to the themed SVG silhouette inside the button. */
  visualClassName: string;
  /** SVG stroke width in 0..64 viewBox units. */
  strokeWidth: number;
  /** Vertical offset for tactile editorial hard shadow in 0..64 viewBox units. */
  shadowOffsetY: number;
}

export interface ResolvedTrailTileVisual {
  territoryId: 1 | 2 | 3 | 4;
  tileIndex: number;
  role: TrailTileRole;
  shape: TerritoryTileShapeSpec;
  scaleTier: TrailTileScaleTier;
  size: TrailTileSizeSpec;
  tone: TerritoryTileToneSpec;
}

/**
 * Reduced, lighter baseline tile scale for the 160-tile Grande Expedição map so
 * the trail breathes visually and the character mascot + PawnFramePedestal
 * remain the unmistakable focal hero on mobile and desktop.
 */
export const TRAIL_TILE_SIZES: Record<TrailTileRole, TrailTileSizeSpec> = {
  current: {
    role: 'current',
    hitPx: 42,
    visualPx: 40,
    hitClassName: 'w-[42px] h-[42px]',
    visualClassName: 'w-[40px] h-[40px]',
    strokeWidth: 3.1,
    shadowOffsetY: 2.8,
  },
  normal: {
    role: 'normal',
    hitPx: 42,
    visualPx: 38,
    hitClassName: 'w-[42px] h-[42px]',
    visualClassName: 'w-[38px] h-[38px]',
    strokeWidth: 3.1,
    shadowOffsetY: 2.5,
  },
  special: {
    role: 'special',
    hitPx: 48,
    visualPx: 44,
    hitClassName: 'w-[48px] h-[48px]',
    visualClassName: 'w-[44px] h-[44px]',
    strokeWidth: 3.0,
    shadowOffsetY: 2.8,
  },
  gate: {
    role: 'gate',
    hitPx: 52,
    visualPx: 48,
    hitClassName: 'w-[52px] h-[52px]',
    visualClassName: 'w-[48px] h-[48px]',
    strokeWidth: 3.0,
    shadowOffsetY: 3.0,
  },
};

const NORMAL_SCALE_SPECS: Record<TrailTileScaleTier, TrailTileSizeSpec> = {
  compact: {
    ...TRAIL_TILE_SIZES.normal,
    visualPx: 35,
    visualClassName: 'w-[35px] h-[35px]',
    strokeWidth: 3.2,
    shadowOffsetY: 2.3,
  },
  standard: {
    ...TRAIL_TILE_SIZES.normal,
    visualPx: 38,
    visualClassName: 'w-[38px] h-[38px]',
    strokeWidth: 3.1,
    shadowOffsetY: 2.5,
  },
  accent: {
    ...TRAIL_TILE_SIZES.normal,
    visualPx: 40,
    visualClassName: 'w-[40px] h-[40px]',
    strokeWidth: 3.0,
    shadowOffsetY: 2.7,
  },
};

const SPECIAL_SCALE_SPECS: Record<TrailTileScaleTier, TrailTileSizeSpec> = {
  compact: {
    ...TRAIL_TILE_SIZES.special,
    visualPx: 42,
    visualClassName: 'w-[42px] h-[42px]',
    strokeWidth: 3.05,
    shadowOffsetY: 2.6,
  },
  standard: {
    ...TRAIL_TILE_SIZES.special,
    visualPx: 44,
    visualClassName: 'w-[44px] h-[44px]',
    strokeWidth: 3.0,
    shadowOffsetY: 2.8,
  },
  accent: {
    ...TRAIL_TILE_SIZES.special,
    visualPx: 46,
    visualClassName: 'w-[46px] h-[46px]',
    strokeWidth: 2.95,
    shadowOffsetY: 2.9,
  },
};

/**
 * Curated silhouette families (3 harmonious variants per territory = 12 bespoke
 * editorial storybook paths) in 0 0 64 64 space centered at (32, 32).
 * Every variant preserves a generous clear center so 1–3 digit tile numbers and
 * special icons stay upright and razor-sharp.
 */
export const TERRITORY_TILE_SHAPE_VARIANTS: Record<
  1 | 2 | 3 | 4,
  readonly [TerritoryTileShapeSpec, TerritoryTileShapeSpec, TerritoryTileShapeSpec]
> = {
  // Território 1 — Bosques da Manhã: pedra-folha, seixo de riacho e broto/bolota orgânica
  1: [
    {
      territoryId: 1,
      shapeId: 'leaf_stone',
      variantId: 'leaf_stone_canopy',
      label: 'Pedra-folha orgânica',
      outerPath:
        'M 32 8 C 42 7.5 52 8.5 55 11.5 C 57.5 14 57 25 55.5 35 C 53.5 47 44 56 31 56.5 C 18 57 8.5 48.5 8 35.5 C 7.5 22 17 8.5 32 8 Z',
      innerDetailPath:
        'M 32 13 C 40 12.5 48 13.5 50.5 16 C 52.5 18 52 26.5 50.8 34.5 C 49.2 44 41.5 51.2 31 51.5 C 20.5 51.8 13.2 45 12.8 35 C 12.4 24 20 13.4 32 13 Z',
      nextHaloPath:
        'M 32 4.5 C 44 4 55 5.2 58.2 8.5 C 61 11.4 60.5 24 58.8 35.5 C 56.5 49.5 45.8 59.5 31 60 C 16.2 60.5 5.2 50.8 4.6 35.8 C 4 20.5 15 5 32 4.5 Z',
    },
    {
      territoryId: 1,
      shapeId: 'leaf_stone',
      variantId: 'leaf_stone_pebble',
      label: 'Seixo de musgo',
      outerPath:
        'M 30 9.5 C 43 8.8 55.5 16.5 56.5 30 C 57.5 43.5 47.5 54.5 33.5 55 C 19.5 55.5 7.8 47.2 7.5 33.2 C 7.2 19.2 17.5 10.2 30 9.5 Z',
      innerDetailPath:
        'M 30.2 14.2 C 40.8 13.7 51 20 51.8 30.5 C 52.6 41 44.5 49.8 33.2 50.2 C 21.8 50.6 12.6 44 12.3 33 C 12 22 20 14.8 30.2 14.2 Z',
      nextHaloPath:
        'M 29.6 6 C 44.8 5.2 59.2 14.2 60.3 29.8 C 61.4 45.4 49.8 58.2 33.8 58.8 C 17.5 59.4 4.2 49.8 3.9 33.5 C 3.6 17.2 15.2 6.8 29.6 6 Z',
    },
    {
      territoryId: 1,
      shapeId: 'leaf_stone',
      variantId: 'leaf_stone_acorn',
      label: 'Broto da clareira',
      outerPath:
        'M 32 7.2 C 43 9.2 54.5 17.8 55.2 32 C 55.8 45.6 45.8 56.2 32 56.4 C 18.2 56.2 8.2 45.6 8.8 32 C 9.5 17.8 21 9.2 32 7.2 Z',
      innerDetailPath:
        'M 32 12.2 C 40.8 13.8 49.8 20.8 50.4 32 C 51 42.8 43 51.4 32 51.6 C 21 51.4 13 42.8 13.6 32 C 14.2 20.8 23.2 13.8 32 12.2 Z',
      nextHaloPath:
        'M 32 3.8 C 45.2 6.2 58.2 16 59 32 C 59.8 47.8 48.2 59.8 32 60 C 15.8 59.8 4.2 47.8 5 32 C 5.8 16 18.8 6.2 32 3.8 Z',
    },
  ],

  // Território 2 — Porto dos Mapas / Arquivo: brasão pergaminho, placa chanfrada e fólio ex-libris
  2: [
    {
      territoryId: 2,
      shapeId: 'scroll_crest',
      variantId: 'scroll_crest_shield',
      label: 'Brasão pergaminho',
      outerPath:
        'M 32 7.5 C 41 7.5 49 9.5 52.5 12 C 54.8 13.7 55.5 16 55.5 19.5 L 55.5 31.5 C 55.5 43.5 46.5 51.5 34.8 56.2 C 33 57 31 57 29.2 56.2 C 17.5 51.5 8.5 43.5 8.5 31.5 L 8.5 19.5 C 8.5 16 9.2 13.7 11.5 12 C 15 9.5 23 7.5 32 7.5 Z',
      innerDetailPath:
        'M 32 12.5 C 39.5 12.5 46 14 48.8 16 C 50.2 17 50.8 18.8 50.8 21.2 L 50.8 31.2 C 50.8 40.8 43.5 47.4 33.8 51.4 C 32.6 51.9 31.4 51.9 30.2 51.4 C 20.5 47.4 13.2 40.8 13.2 31.2 L 13.2 21.2 C 13.2 18.8 13.8 17 15.2 16 C 18 14 24.5 12.5 32 12.5 Z',
      nextHaloPath:
        'M 32 4 C 42.5 4 51.5 6.3 55.5 9.2 C 58.2 11.2 59 14 59 18.2 L 59 31.8 C 59 45.6 48.8 54.8 35.4 60 C 33.2 60.9 30.8 60.9 28.6 60 C 15.2 54.8 5 45.6 5 31.8 L 5 18.2 C 5 14 5.8 11.2 8.5 9.2 C 12.5 6.3 21.5 4 32 4 Z',
    },
    {
      territoryId: 2,
      shapeId: 'scroll_crest',
      variantId: 'scroll_crest_tablet',
      label: 'Placa de arquivo',
      outerPath:
        'M 18 9 L 46 9 Q 48 9 49.5 10.5 L 53.5 14.5 Q 55 16 55 18 L 55 46 Q 55 48 53.5 49.5 L 49.5 53.5 Q 48 55 46 55 L 18 55 Q 16 55 14.5 53.5 L 10.5 49.5 Q 9 48 9 46 L 9 18 Q 9 16 10.5 14.5 L 14.5 10.5 Q 16 9 18 9 Z',
      innerDetailPath:
        'M 20 13.5 L 44 13.5 Q 45.5 13.5 46.8 14.8 L 49.2 17.2 Q 50.5 18.5 50.5 20 L 50.5 44 Q 50.5 45.5 49.2 46.8 L 46.8 49.2 Q 45.5 50.5 44 50.5 L 20 50.5 Q 18.5 50.5 17.2 49.2 L 14.8 46.8 Q 13.5 45.5 13.5 44 L 13.5 20 Q 13.5 18.5 14.8 17.2 L 17.2 14.8 Q 18.5 13.5 20 13.5 Z',
      nextHaloPath:
        'M 16.5 5.5 L 47.5 5.5 Q 50 5.5 51.8 7.3 L 56.7 12.2 Q 58.5 14 58.5 16.5 L 58.5 47.5 Q 58.5 50 56.7 51.8 L 51.8 56.7 Q 50 58.5 47.5 58.5 L 16.5 58.5 Q 14 58.5 12.2 56.7 L 7.3 51.8 Q 5.5 50 5.5 47.5 L 5.5 16.5 Q 5.5 14 7.3 12.2 L 12.2 7.3 Q 14 5.5 16.5 5.5 Z',
    },
    {
      territoryId: 2,
      shapeId: 'scroll_crest',
      variantId: 'scroll_crest_folio',
      label: 'Fólio ex-libris',
      outerPath:
        'M 17 8.8 C 25 7.4 39 7.4 47 8.8 C 52.5 9.8 55 13.2 54.4 18.8 C 53.7 25 53.7 39 54.4 45.2 C 55 50.8 52.5 54.2 47 55.2 C 39 56.6 25 56.6 17 55.2 C 11.5 54.2 9 50.8 9.6 45.2 C 10.3 39 10.3 25 9.6 18.8 C 9 13.2 11.5 9.8 17 8.8 Z',
      innerDetailPath:
        'M 19.5 13.5 C 26.2 12.4 37.8 12.4 44.5 13.5 C 48.6 14.2 50.4 16.8 50 21 C 49.4 26.2 49.4 37.8 50 43 C 50.4 47.2 48.6 49.8 44.5 50.5 C 37.8 51.6 26.2 51.6 19.5 50.5 C 15.4 49.8 13.6 47.2 14 43 C 14.6 37.8 14.6 26.2 14 21 C 13.6 16.8 15.4 14.2 19.5 13.5 Z',
      nextHaloPath:
        'M 15.5 5.4 C 24.5 3.8 39.5 3.8 48.5 5.4 C 55.2 6.6 58.4 11 57.6 17.8 C 56.8 24.8 56.8 39.2 57.6 46.2 C 58.4 53 55.2 57.4 48.5 58.6 C 39.5 60.2 24.5 60.2 15.5 58.6 C 8.8 57.4 5.6 53 6.4 46.2 C 7.2 39.2 7.2 24.8 6.4 17.8 C 5.6 11 8.8 6.6 15.5 5.4 Z',
    },
  ],

  // Território 3 — Colinas Estelares / Costa: hexágono vertical, astrolábio horizontal e octante náutico
  3: [
    {
      territoryId: 3,
      shapeId: 'compass_hexagon',
      variantId: 'compass_hexagon_upright',
      label: 'Hexágono bússola',
      outerPath:
        'M 27.25 9.25 Q 32 6.5 36.75 9.25 L 49.35 16.5 Q 54.1 19.25 54.1 24.75 L 54.1 39.25 Q 54.1 44.75 49.35 47.5 L 36.75 54.75 Q 32 57.5 27.25 54.75 L 14.65 47.5 Q 9.9 44.75 9.9 39.25 L 9.9 24.75 Q 9.9 19.25 14.65 16.5 Z',
      innerDetailPath:
        'M 28.2 13.7 Q 32 11.5 35.8 13.7 L 46 19.6 Q 49.8 21.8 49.8 26.2 L 49.8 37.8 Q 49.8 42.2 46 44.4 L 35.8 50.3 Q 32 52.5 28.2 50.3 L 18 44.4 Q 14.2 42.2 14.2 37.8 L 14.2 26.2 Q 14.2 21.8 18 19.6 Z',
      nextHaloPath:
        'M 26.6 6.2 Q 32 3.1 37.4 6.2 L 51.8 14.5 Q 57.2 17.6 57.2 23.8 L 57.2 40.2 Q 57.2 46.4 51.8 49.5 L 37.4 57.8 Q 32 60.9 26.6 57.8 L 12.2 49.5 Q 6.8 46.4 6.8 40.2 L 6.8 23.8 Q 6.8 17.6 12.2 14.5 Z',
    },
    {
      territoryId: 3,
      shapeId: 'compass_hexagon',
      variantId: 'compass_hexagon_horizon',
      label: 'Astrolábio horizonte',
      outerPath:
        'M 21.5 10.2 L 42.5 10.2 Q 46.2 10.2 48.2 13.4 L 55.6 27.8 Q 57.4 32 55.6 36.2 L 48.2 50.6 Q 46.2 53.8 42.5 53.8 L 21.5 53.8 Q 17.8 53.8 15.8 50.6 L 8.4 36.2 Q 6.6 32 8.4 27.8 L 15.8 13.4 Q 17.8 10.2 21.5 10.2 Z',
      innerDetailPath:
        'M 23.5 14.6 L 40.5 14.6 Q 43.4 14.6 45 17.2 L 51 28.8 Q 52.4 32 51 35.2 L 45 46.8 Q 43.4 49.4 40.5 49.4 L 23.5 49.4 Q 20.6 49.4 19 46.8 L 13 35.2 Q 11.6 32 13 28.8 L 19 17.2 Q 20.6 14.6 23.5 14.6 Z',
      nextHaloPath:
        'M 20.2 6.8 L 43.8 6.8 Q 48 6.8 50.3 10.6 L 58.6 27.1 Q 60.8 32 58.6 36.9 L 50.3 53.4 Q 48 57.2 43.8 57.2 L 20.2 57.2 Q 16 57.2 13.7 53.4 L 5.4 36.9 Q 3.2 32 5.4 27.1 L 13.7 10.6 Q 16 6.8 20.2 6.8 Z',
    },
    {
      territoryId: 3,
      shapeId: 'compass_hexagon',
      variantId: 'compass_hexagon_octant',
      label: 'Octante estelar',
      outerPath:
        'M 24.2 8.6 L 39.8 8.6 Q 42.5 8.6 44.5 10.6 L 53.4 19.5 Q 55.4 21.5 55.4 24.2 L 55.4 39.8 Q 55.4 42.5 53.4 44.5 L 44.5 53.4 Q 42.5 55.4 39.8 55.4 L 24.2 55.4 Q 21.5 55.4 19.5 53.4 L 10.6 44.5 Q 8.6 42.5 8.6 39.8 L 8.6 24.2 Q 8.6 21.5 10.6 19.5 L 19.5 10.6 Q 21.5 8.6 24.2 8.6 Z',
      innerDetailPath:
        'M 25.8 13.4 L 38.2 13.4 Q 40.4 13.4 42 15 L 49 22 Q 50.6 23.6 50.6 25.8 L 50.6 38.2 Q 50.6 40.4 49 42 L 42 49 Q 40.4 50.6 38.2 50.6 L 25.8 50.6 Q 23.6 50.6 22 49 L 15 42 Q 13.4 40.4 13.4 38.2 L 13.4 25.8 Q 13.4 23.6 15 22 L 22 15 Q 23.6 13.4 25.8 13.4 Z',
      nextHaloPath:
        'M 23.2 5.2 L 40.8 5.2 Q 43.9 5.2 46.2 7.5 L 56.5 17.8 Q 58.8 20.1 58.8 23.2 L 58.8 40.8 Q 58.8 43.9 56.5 46.2 L 46.2 56.5 Q 43.9 58.8 40.8 58.8 L 23.2 58.8 Q 20.1 58.8 17.8 56.5 L 7.5 46.2 Q 5.2 43.9 5.2 40.8 L 5.2 23.2 Q 5.2 20.1 7.5 17.8 L 17.8 7.5 Q 20.1 5.2 23.2 5.2 Z',
    },
  ],

  // Território 4 — Jardins Reais / Cume: selo real recortado, medalhão quadrifólio e sinete coroado
  4: [
    {
      territoryId: 4,
      shapeId: 'royal_seal',
      variantId: 'royal_seal_rosette',
      label: 'Selo real',
      outerPath:
        'M 23.8 12.1 Q 32 3.2 40.2 12.1 Q 52.4 11.6 51.9 23.8 Q 60.8 32 51.9 40.2 Q 52.4 52.4 40.2 51.9 Q 32 60.8 23.8 51.9 Q 11.6 52.4 12.1 40.2 Q 3.2 32 12.1 23.8 Q 11.6 11.6 23.8 12.1 Z',
      innerDetailPath:
        'M 32 14.5 A 17.5 17.5 0 1 0 32 49.5 A 17.5 17.5 0 1 0 32 14.5 Z',
      nextHaloPath:
        'M 22.8 9.8 Q 32 0.8 41.2 9.8 Q 54.6 9.3 54.1 22.8 Q 63.2 32 54.1 41.2 Q 54.6 54.6 41.2 54.1 Q 32 63.2 22.8 54.1 Q 9.4 54.6 9.9 41.2 Q 0.8 32 9.9 22.8 Q 9.4 9.3 22.8 9.8 Z',
    },
    {
      territoryId: 4,
      shapeId: 'royal_seal',
      variantId: 'royal_seal_medallion',
      label: 'Medalhão quadrifólio',
      outerPath:
        'M 19.5 14.5 C 23 6.5 41 6.5 44.5 14.5 C 46.8 16.2 47.8 17.2 49.5 19.5 C 57.5 23 57.5 41 49.5 44.5 C 47.8 46.8 46.8 47.8 44.5 49.5 C 41 57.5 23 57.5 19.5 49.5 C 17.2 47.8 16.2 46.8 14.5 44.5 C 6.5 41 6.5 23 14.5 19.5 C 16.2 17.2 17.2 16.2 19.5 14.5 Z',
      innerDetailPath:
        'M 21.8 17.8 C 24.8 12 39.2 12 42.2 17.8 C 43.8 19.2 44.8 20.2 46.2 21.8 C 52 24.8 52 39.2 46.2 42.2 C 44.8 43.8 43.8 44.8 42.2 46.2 C 39.2 52 24.8 52 21.8 46.2 C 20.2 44.8 19.2 43.8 17.8 42.2 C 12 39.2 12 24.8 17.8 21.8 C 19.2 20.2 20.2 19.2 21.8 17.8 Z',
      nextHaloPath:
        'M 18 12.2 C 22 3.2 42 3.2 46 12.2 C 48.6 14 50 15.4 51.8 18 C 60.8 22 60.8 42 51.8 46 C 50 48.6 48.6 50 46 51.8 C 42 60.8 22 60.8 18 51.8 C 15.4 50 14 48.6 12.2 46 C 3.2 42 3.2 22 12.2 18 C 14 15.4 15.4 14 18 12.2 Z',
    },
    {
      territoryId: 4,
      shapeId: 'royal_seal',
      variantId: 'royal_seal_crown',
      label: 'Sinete real',
      outerPath:
        'M 32 7.2 C 42.5 7.2 50.8 10.6 53.6 14.8 C 56.2 18.8 56.2 25.5 56.2 32 C 56.2 38.5 56.2 45.2 53.6 49.2 C 50.8 53.4 42.5 56.8 32 56.8 C 21.5 56.8 13.2 53.4 10.4 49.2 C 7.8 45.2 7.8 38.5 7.8 32 C 7.8 25.5 7.8 18.8 10.4 14.8 C 13.2 10.6 21.5 7.2 32 7.2 Z',
      innerDetailPath:
        'M 32 12.2 C 40.5 12.2 47.2 14.8 49.4 18.2 C 51.4 21.4 51.4 26.8 51.4 32 C 51.4 37.2 51.4 42.6 49.4 45.8 C 47.2 49.2 40.5 51.8 32 51.8 C 23.5 51.8 16.8 49.2 14.6 45.8 C 12.6 42.6 12.6 37.2 12.6 32 C 12.6 26.8 12.6 21.4 14.6 18.2 C 16.8 14.8 23.5 12.2 32 12.2 Z',
      nextHaloPath:
        'M 32 3.8 C 44.2 3.8 53.8 7.8 57 12.6 C 60 17.2 60 24.8 60 32 C 60 39.2 60 46.8 57 51.4 C 53.8 56.2 44.2 60.2 32 60.2 C 19.8 60.2 10.2 56.2 7 51.4 C 4 46.8 4 39.2 4 32 C 4 24.8 4 17.2 7 12.6 C 10.2 7.8 19.8 3.8 32 3.8 Z',
    },
  ],
};

/**
 * Primary canonical silhouette per territory (preserved for backwards
 * compatibility with territory badges, gates, and tests).
 */
export const TERRITORY_TILE_SHAPES: Record<1 | 2 | 3 | 4, TerritoryTileShapeSpec> = {
  1: TERRITORY_TILE_SHAPE_VARIANTS[1][0],
  2: TERRITORY_TILE_SHAPE_VARIANTS[2][0],
  3: TERRITORY_TILE_SHAPE_VARIANTS[3][0],
  4: TERRITORY_TILE_SHAPE_VARIANTS[4][0],
};

/**
 * Curated 3-tone palettes per territory for subtle tonal rhythm within each
 * 10-tile segment while maintaining high contrast (>= 4.5:1) for tile numbers
 * and unmistakable separation between traversed, unlocked, and locked states.
 */
export const TERRITORY_TILE_TONES: Record<
  1 | 2 | 3 | 4,
  readonly [TerritoryTileToneSpec, TerritoryTileToneSpec, TerritoryTileToneSpec]
> = {
  // Território 1 — Bosques da Manhã
  1: [
    {
      toneId: 'bosque_folha',
      traversedBg: '#CBE4BD',
      traversedRing: '#157A4B',
      traversedText: '#231B15',
      unlockedBg: '#FAF5E8',
      unlockedRing: '#7FB069',
      unlockedText: '#231B15',
      lockedBg: '#E6E2D3',
      lockedRing: '#928E7C',
      lockedText: '#54493D',
    },
    {
      toneId: 'bosque_musgo',
      traversedBg: '#BCD9A9',
      traversedRing: '#145338',
      traversedText: '#231B15',
      unlockedBg: '#F2F6E7',
      unlockedRing: '#5D9855',
      unlockedText: '#231B15',
      lockedBg: '#DFDDD0',
      lockedRing: '#858875',
      lockedText: '#4F463B',
    },
    {
      toneId: 'bosque_clareira',
      traversedBg: '#D9EBC7',
      traversedRing: '#2A8556',
      traversedText: '#231B15',
      unlockedBg: '#F6F3E1',
      unlockedRing: '#8FB86E',
      unlockedText: '#231B15',
      lockedBg: '#ECE7D8',
      lockedRing: '#9D9784',
      lockedText: '#594D40',
    },
  ],
  // Território 2 — Porto dos Mapas / Arquivo
  2: [
    {
      toneId: 'arquivo_pergaminho',
      traversedBg: '#F2D9A2',
      traversedRing: '#B4730A',
      traversedText: '#231B15',
      unlockedBg: '#FAF5E8',
      unlockedRing: '#C99E5C',
      unlockedText: '#231B15',
      lockedBg: '#EAE1CE',
      lockedRing: '#9B8C78',
      lockedText: '#584B3F',
    },
    {
      toneId: 'arquivo_ocre',
      traversedBg: '#EACA87',
      traversedRing: '#9A6312',
      traversedText: '#231B15',
      unlockedBg: '#F7EED9',
      unlockedRing: '#B5833E',
      unlockedText: '#231B15',
      lockedBg: '#E2D7C2',
      lockedRing: '#8F7F6B',
      lockedText: '#524539',
    },
    {
      toneId: 'arquivo_vellum',
      traversedBg: '#F7E4B8',
      traversedRing: '#C4841D',
      traversedText: '#231B15',
      unlockedBg: '#FBF6EA',
      unlockedRing: '#D4AC6D',
      unlockedText: '#231B15',
      lockedBg: '#EFE7D6',
      lockedRing: '#A69682',
      lockedText: '#5D4F43',
    },
  ],
  // Território 3 — Colinas Estelares / Costa
  3: [
    {
      toneId: 'costa_brisa',
      traversedBg: '#CCD9F0',
      traversedRing: '#1C56D9',
      traversedText: '#231B15',
      unlockedBg: '#FAF5E8',
      unlockedRing: '#8FA3C9',
      unlockedText: '#231B15',
      lockedBg: '#E4E2DC',
      lockedRing: '#8E8E8B',
      lockedText: '#524942',
    },
    {
      toneId: 'costa_ardosia',
      traversedBg: '#B9CBEB',
      traversedRing: '#1D46A8',
      traversedText: '#231B15',
      unlockedBg: '#EFF3F9',
      unlockedRing: '#6E88B8',
      unlockedText: '#231B15',
      lockedBg: '#DDDCE0',
      lockedRing: '#81858E',
      lockedText: '#4D4640',
    },
    {
      toneId: 'costa_neblina',
      traversedBg: '#DCE6F6',
      traversedRing: '#3B6FD4',
      traversedText: '#231B15',
      unlockedBg: '#F5F6F9',
      unlockedRing: '#9FB1D4',
      unlockedText: '#231B15',
      lockedBg: '#EAE8E1',
      lockedRing: '#989690',
      lockedText: '#584E45',
    },
  ],
  // Território 4 — Jardins Reais / Cume
  4: [
    {
      toneId: 'jardim_sol',
      traversedBg: '#FBE08B',
      traversedRing: '#D63B27',
      traversedText: '#231B15',
      unlockedBg: '#FAF5E8',
      unlockedRing: '#E07A5F',
      unlockedText: '#231B15',
      lockedBg: '#EAE0CF',
      lockedRing: '#9C8877',
      lockedText: '#584A3E',
    },
    {
      toneId: 'jardim_ambar',
      traversedBg: '#F6D072',
      traversedRing: '#B83220',
      traversedText: '#231B15',
      unlockedBg: '#FAEFDA',
      unlockedRing: '#C96348',
      unlockedText: '#231B15',
      lockedBg: '#E3D6C4',
      lockedRing: '#907B6B',
      lockedText: '#514439',
    },
    {
      toneId: 'jardim_mel',
      traversedBg: '#FCEAB0',
      traversedRing: '#D9613A',
      traversedText: '#231B15',
      unlockedBg: '#FCF6E7',
      unlockedRing: '#E5946D',
      unlockedText: '#231B15',
      lockedBg: '#F0E6D6',
      lockedRing: '#A69281',
      lockedText: '#5D4F43',
    },
  ],
};

// Non-repeating cyclic rhythms across each 10-tile segment (zero adjacent duplicates)
const SEGMENT_SHAPE_PATTERN: readonly number[] = [0, 1, 2, 0, 2, 1, 0, 2, 1, 2];
const SEGMENT_SCALE_PATTERN: readonly TrailTileScaleTier[] = [
  'standard',
  'compact',
  'accent',
  'compact',
  'standard',
  'accent',
  'compact',
  'standard',
  'accent',
  'compact',
];
const SEGMENT_TONE_PATTERN: readonly number[] = [0, 2, 1, 0, 1, 2, 0, 2, 1, 2];

function normalizeTerritoryId(territoryId: number): 1 | 2 | 3 | 4 {
  if (territoryId === 2 || territoryId === 3 || territoryId === 4) {
    return territoryId;
  }
  return 1;
}

export function getTerritoryTileShape(territoryId: number): TerritoryTileShapeSpec {
  return TERRITORY_TILE_SHAPES[normalizeTerritoryId(territoryId)];
}

export function resolveTrailTileRole(params: {
  isCurrent: boolean;
  isGateTile: boolean;
  isFinishTile: boolean;
  isSpecial: boolean;
}): TrailTileRole {
  if (params.isCurrent) return 'current';
  if (params.isGateTile || params.isFinishTile) return 'gate';
  if (params.isSpecial) return 'special';
  return 'normal';
}

export function getTrailTileSizeSpec(role: TrailTileRole): TrailTileSizeSpec {
  return TRAIL_TILE_SIZES[role];
}

/**
 * Resolves deterministic, subtle intra-segment variation of silhouette,
 * compact relative size, and territory color nuance for any tile (1..160).
 * - Preserves iconic primary silhouette & anchor size on territory gates
 *   (40, 80, 120, 160) and crisp compact 40px scale on the player's current tile.
 * - Guarantees that adjacent tiles inside a 10-tile segment avoid identical
 *   consecutive shapes, sizes, and tones so the trail reads like hand-laid stones.
 */
export function resolveTrailTileVisual(params: {
  territoryId: number;
  tileIndex: number;
  role: TrailTileRole;
}): ResolvedTrailTileVisual {
  const territoryId = normalizeTerritoryId(params.territoryId);
  const safeIndex = Math.max(1, Math.floor(params.tileIndex || 1));
  const localIndex = (safeIndex - 1) % 10;
  const segmentIndex = Math.floor((safeIndex - 1) / 10);

  const variants = TERRITORY_TILE_SHAPE_VARIANTS[territoryId];
  const tones = TERRITORY_TILE_TONES[territoryId];

  // Territory gate & finish tiles always display the iconic primary silhouette (0);
  // using segmentIndex % 2 guarantees tile 9 of every segment (localIndex 8) is 1 or 2, never 0.
  const shapeVariantIndex =
    params.role === 'gate'
      ? 0
      : (SEGMENT_SHAPE_PATTERN[localIndex] + (segmentIndex % 2)) % variants.length;
  const shape = variants[shapeVariantIndex] ?? variants[0];

  const toneIndex = (SEGMENT_TONE_PATTERN[localIndex] + segmentIndex) % tones.length;
  const tone = tones[toneIndex] ?? tones[0];

  const rawScaleTier =
    SEGMENT_SCALE_PATTERN[(localIndex + segmentIndex * 3) % SEGMENT_SCALE_PATTERN.length];

  let scaleTier: TrailTileScaleTier = 'standard';
  let size: TrailTileSizeSpec = TRAIL_TILE_SIZES[params.role];

  if (params.role === 'normal') {
    scaleTier = rawScaleTier;
    size = NORMAL_SCALE_SPECS[scaleTier];
  } else if (params.role === 'special') {
    scaleTier = rawScaleTier;
    size = SPECIAL_SCALE_SPECS[scaleTier];
  }

  return {
    territoryId,
    tileIndex: safeIndex,
    role: params.role,
    shape,
    scaleTier,
    size,
    tone,
  };
}

export function resolveNormalTileToneColors(
  tone: TerritoryTileToneSpec,
  state: TrailTileToneState
): { bg: string; text: string; ring: string } {
  if (state === 'locked') {
    return {
      bg: tone.lockedBg,
      text: tone.lockedText,
      ring: tone.lockedRing,
    };
  }
  if (state === 'traversed') {
    return {
      bg: tone.traversedBg,
      text: tone.traversedText,
      ring: tone.traversedRing,
    };
  }
  return {
    bg: tone.unlockedBg,
    text: tone.unlockedText,
    ring: tone.unlockedRing,
  };
}
