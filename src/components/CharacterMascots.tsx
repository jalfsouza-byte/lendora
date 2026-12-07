import React, { createContext, useContext, useEffect, useState } from 'react';
import { Check, Crown, Lock } from 'lucide-react';
import { ALL_PAWNS, getPawnDefinition, isPremiumPawnId } from '@/src/config/gameConfig';
import type { PawnId } from '@/src/types/game';
import type {
  CoinCosmeticId,
  EquippedPawnColorsMap,
  PawnColorCosmeticId,
} from '@/src/types/coins';
import {
  isPawnUnlockedForPlan,
  type PremiumFeatureKey,
  type UserPlanTier,
} from '@/src/types/plan';
import {
  buildStickerSilhouetteFilters,
  CURRENT_USER_PAWN_COLOR,
  formatPawnShortLabel,
  type PawnBadgeSummary,
} from '@/src/components/pawnVisuals';
import {
  getCachedRecoloredMascotSrc,
  getPremiumFallbackSvgPalette,
  recolorMascotImageDataUrl,
} from '@/src/components/mascotColorRecolor';
import {
  MascotBustAccessoryOverlay,
  PawnFramePedestal,
  resolveTrailPawnCosmetics,
} from '@/src/components/coins/CoinCollectorVisuals';
import {
  MASCOT_MOOD_META,
  type MascotMood,
} from '@/src/components/mascotExpressionHelpers';

const EMPTY_COLOR_VARIANTS: readonly PawnColorCosmeticId[] = [];

interface MascotCosmeticContextValue {
  equippedPawnColors: EquippedPawnColorsMap;
  equippedFrameId: CoinCosmeticId | null;
  equippedAccessoryId: CoinCosmeticId | null;
  mascotMood: MascotMood;
}

const MascotColorContext = createContext<MascotCosmeticContextValue>({
  equippedPawnColors: {},
  equippedFrameId: null,
  equippedAccessoryId: null,
  mascotMood: 'neutral',
});

export const MascotColorProvider: React.FC<{
  equippedPawnColors?: EquippedPawnColorsMap;
  equippedFrameId?: CoinCosmeticId | null;
  equippedAccessoryId?: CoinCosmeticId | null;
  mascotMood?: MascotMood;
  children: React.ReactNode;
}> = ({
  equippedPawnColors,
  equippedFrameId = null,
  equippedAccessoryId = null,
  mascotMood = 'neutral',
  children,
}) => (
  <MascotColorContext.Provider
    value={{
      equippedPawnColors: equippedPawnColors ?? {},
      equippedFrameId: equippedFrameId ?? null,
      equippedAccessoryId: equippedAccessoryId ?? null,
      mascotMood,
    }}
  >
    {children}
  </MascotColorContext.Provider>
);

export function useMascotMoodContext(): MascotMood {
  return useContext(MascotColorContext).mascotMood;
}

function useResolvedPawnColorVariants(
  pawnId: PawnId,
  explicitVariants?: readonly PawnColorCosmeticId[],
  usePlayerEquipped = true
): readonly PawnColorCosmeticId[] {
  const { equippedPawnColors } = useContext(MascotColorContext);
  if (explicitVariants !== undefined) {
    return explicitVariants;
  }
  if (!usePlayerEquipped) {
    return EMPTY_COLOR_VARIANTS;
  }
  return equippedPawnColors[pawnId] ?? EMPTY_COLOR_VARIANTS;
}

export interface PawnVisualTheme {
  imageSrc: string;
  bgHex: string;
  accentHex: string;
  bannerTextHex: string;
  fallbackGlyph: string;
}

/**
 * Official Lendora character illustration paths & color tokens.
 */
export const PAWN_VISUAL_THEME: Record<PawnId, PawnVisualTheme> = {
  frog: {
    imageSrc: '/images/sapo.png',
    bgHex: '#7FB069',
    accentHex: '#157A4B',
    bannerTextHex: '#FAF5E8',
    fallbackGlyph: 'S',
  },
  owl: {
    imageSrc: '/images/coruja.png',
    bgHex: '#C99E5C',
    accentHex: '#D9910F',
    bannerTextHex: '#231B15',
    fallbackGlyph: 'C',
  },
  fox: {
    imageSrc: '/images/raposa.png',
    bgHex: '#E07A5F',
    accentHex: '#D63B27',
    bannerTextHex: '#FAF5E8',
    fallbackGlyph: 'R',
  },
  cat: {
    imageSrc: '/images/gato.png',
    bgHex: '#8FA3C9',
    accentHex: '#8FA3C9',
    bannerTextHex: '#231B15',
    fallbackGlyph: 'G',
  },
  wolf: {
    imageSrc: '/images/lobo.png',
    bgHex: '#D9910F',
    accentHex: '#B47608',
    bannerTextHex: '#FAF5E8',
    fallbackGlyph: 'L',
  },
  turtle: {
    imageSrc: '/images/tartaruga.png',
    bgHex: '#4B7BE5',
    accentHex: '#1C56D9',
    bannerTextHex: '#FAF5E8',
    fallbackGlyph: 'T',
  },
};

/**
 * Clean editorial SVG stand-ins used automatically if `/images/lobo.png` or
 * `/images/tartaruga.png` have not yet been placed in `public/images/`.
 */
const PremiumFallbackIllustration: React.FC<{
  pawnId: 'wolf' | 'turtle';
  alt: string;
  colorVariants?: readonly PawnColorCosmeticId[];
  className?: string;
  style?: React.CSSProperties;
}> = ({
  pawnId,
  alt,
  colorVariants = EMPTY_COLOR_VARIANTS,
  className = 'w-full h-full object-contain',
  style,
}) => {
  const palette = getPremiumFallbackSvgPalette(pawnId, colorVariants);

  if (pawnId === 'wolf') {
    return (
      <svg
        viewBox="0 0 120 120"
        role="img"
        aria-label={alt}
        style={style}
        className={`${className} select-none`}
      >
        {/* Artisan Bookbinder Wolf Bust Silhouette */}
        <path
          d="M28 54 L22 20 L46 36 C51 34 69 34 74 36 L98 20 L92 54 C97 64 96 78 88 89 L84 106 L36 106 L32 89 C24 78 23 64 28 54 Z"
          fill={palette.wolfFur}
          stroke="#231B15"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        {/* Inner ears */}
        <path
          d="M29 29 L41 38 L31 46 Z"
          fill={palette.wolfGoldPrimary}
          stroke="#231B15"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M91 29 L79 38 L89 46 Z"
          fill={palette.wolfGoldPrimary}
          stroke="#231B15"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        {/* Warm parchment cheeks & snout */}
        <path
          d="M36 62 C44 56 54 55 60 58 C66 55 76 56 84 62 C86 76 76 90 60 92 C44 90 34 76 36 62 Z"
          fill="#F2EBD9"
          stroke="#231B15"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        {/* Leather workshop apron collar */}
        <path
          d="M34 89 C45 96 75 96 86 89 L84 108 L36 108 Z"
          fill={palette.wolfGoldDark}
          stroke="#231B15"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
        {/* Stitched gold bookbinding clasp */}
        <rect x="48" y="93" width="24" height="12" rx="3" fill="#FAF5E8" stroke="#231B15" strokeWidth="2.5" />
        <line x1="60" y1="93" x2="60" y2="105" stroke={palette.wolfGoldDark} strokeWidth="2.5" />
        {/* Brass monocle / workshop spectacles */}
        <circle cx="47" cy="58" r="8.5" fill="#FAF5E8" stroke={palette.wolfGoldPrimary} strokeWidth="3" />
        <circle cx="73" cy="58" r="8.5" fill="#FAF5E8" stroke={palette.wolfGoldPrimary} strokeWidth="3" />
        <line x1="55.5" y1="58" x2="64.5" y2="58" stroke={palette.wolfGoldPrimary} strokeWidth="3" />
        <circle cx="47" cy="58" r="3.4" fill="#231B15" />
        <circle cx="73" cy="58" r="3.4" fill="#231B15" />
        {/* Nose & serene artisan smile */}
        <path d="M54 71 L66 71 L60 78 Z" fill="#231B15" />
        <path d="M52 82 Q60 87 68 82" fill="none" stroke="#231B15" strokeWidth="2.8" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 120 120"
      role="img"
      aria-label={alt}
      style={style}
      className={`${className} select-none`}
    >
      {/* Astronomer Turtle Observatory Shell & Bust */}
      <path
        d="M22 86 C20 50 40 28 66 30 C92 32 104 54 102 86 Z"
        fill={palette.turtleShell}
        stroke="#231B15"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {/* Astrolabe & constellation arcs on shell */}
      <circle cx="66" cy="58" r="18" fill="none" stroke={palette.turtleGold} strokeWidth="2.6" strokeDasharray="4 3" />
      <circle cx="66" cy="58" r="8" fill="#145338" stroke={palette.turtleGold} strokeWidth="2.4" />
      <circle cx="53" cy="46" r="2.2" fill={palette.turtleGold} />
      <circle cx="80" cy="49" r="2.6" fill={palette.turtleGold} />
      <circle cx="78" cy="70" r="2" fill="#FAF5E8" />
      {/* Warm brass shell rim */}
      <path
        d="M20 84 C44 92 84 92 104 84 L100 94 C78 102 44 102 24 94 Z"
        fill={palette.turtleGold}
        stroke="#231B15"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      {/* Contemplative turtle head & brass telescope collar */}
      <path
        d="M18 68 C16 54 27 45 38 48 C48 51 50 64 46 74 L44 92 L24 92 Z"
        fill="#5F9E78"
        stroke="#231B15"
        strokeWidth="3.8"
        strokeLinejoin="round"
      />
      {/* Scholar glasses & friendly eye */}
      <circle cx="31" cy="61" r="6.5" fill="#FAF5E8" stroke="#231B15" strokeWidth="2.4" />
      <circle cx="31.5" cy="61" r="2.8" fill="#231B15" />
      <path d="M23 73 Q30 77 36 73" fill="none" stroke="#231B15" strokeWidth="2.4" strokeLinecap="round" />
      {/* Small feet */}
      <ellipse cx="44" cy="100" rx="10" ry="6" fill="#5F9E78" stroke="#231B15" strokeWidth="3" />
      <ellipse cx="82" cy="100" rx="10" ry="6" fill="#5F9E78" stroke="#231B15" strokeWidth="3" />
    </svg>
  );
};

export function resolveMascotImageSrc(pawnId: PawnId): string {
  const theme = PAWN_VISUAL_THEME[pawnId] ?? PAWN_VISUAL_THEME.owl;
  return theme.imageSrc;
}

const MascotImage: React.FC<{
  pawnId: PawnId;
  alt: string;
  colorVariants?: readonly PawnColorCosmeticId[];
  className?: string;
  style?: React.CSSProperties;
}> = ({
  pawnId,
  alt,
  colorVariants = EMPTY_COLOR_VARIANTS,
  className = 'w-full h-full object-contain object-bottom',
  style,
}) => {
  const theme = PAWN_VISUAL_THEME[pawnId] ?? PAWN_VISUAL_THEME.owl;
  const variantsKey =
    colorVariants.length > 0 ? [...colorVariants].sort().join(',') : '';
  const assetKey = `${pawnId}|${theme.imageSrc}`;
  const variantRequestKey = `${assetKey}|${variantsKey}`;

  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [recoloredEntry, setRecoloredEntry] = useState<{
    key: string;
    src: string;
  } | null>(null);

  const cachedSrc =
    colorVariants.length > 0
      ? getCachedRecoloredMascotSrc(theme.imageSrc, pawnId, colorVariants)
      : theme.imageSrc;

  const resolvedRecoloredSrc =
    colorVariants.length === 0
      ? theme.imageSrc
      : cachedSrc ??
        (recoloredEntry?.key === variantRequestKey
          ? recoloredEntry.src
          : null);

  const isRecolorPending =
    colorVariants.length > 0 && resolvedRecoloredSrc === null;

  const displaySrc = resolvedRecoloredSrc ?? theme.imageSrc;

  useEffect(() => {
    if (colorVariants.length === 0 || cachedSrc) {
      return;
    }

    let cancelled = false;
    recolorMascotImageDataUrl(theme.imageSrc, pawnId, colorVariants)
      .then((dataUrl) => {
        if (!cancelled) {
          setRecoloredEntry({ key: variantRequestKey, src: dataUrl });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRecoloredEntry({ key: variantRequestKey, src: theme.imageSrc });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pawnId, theme.imageSrc, variantRequestKey, cachedSrc, colorVariants.length]);

  const isFailed = failedKey === assetKey;

  if (isFailed) {
    if (pawnId === 'wolf' || pawnId === 'turtle') {
      return (
        <PremiumFallbackIllustration
          pawnId={pawnId}
          alt={alt}
          colorVariants={colorVariants}
          className={className}
          style={style}
        />
      );
    }
    return (
      <span
        aria-label={alt}
        className="w-full h-full flex items-center justify-center font-display font-extrabold text-[#231B15] text-lg select-none"
      >
        {theme.fallbackGlyph}
      </span>
    );
  }

  return (
    <img
      key={assetKey}
      src={displaySrc}
      alt={alt}
      decoding="async"
      data-recolor-pending={isRecolorPending ? 'true' : undefined}
      onLoad={(e) => {
        if (e.currentTarget.naturalWidth === 0) {
          setFailedKey(assetKey);
        }
      }}
      onError={() => setFailedKey(assetKey)}
      referrerPolicy="no-referrer"
      draggable={false}
      style={
        isRecolorPending
          ? { ...style, opacity: 0 }
          : style
      }
      className={`${className} select-none`}
    />
  );
};

/**
 * Subtle editorial storybook expression emblem rendered near the upper-right
 * contour of the mascot when an active dynamic mood is present. Keeps the
 * mascot's face and any equipped coinWallet accessory 100% unobstructed.
 */
export const MascotMoodExpressionOverlay: React.FC<{
  mood: MascotMood;
  compact?: boolean;
}> = ({ mood, compact = false }) => {
  if (mood === 'neutral') return null;

  const sizeClass = compact
    ? 'w-[42%] h-[42%] -top-[6%] -right-[8%]'
    : 'w-[36%] h-[36%] -top-[4%] -right-[6%]';

  if (mood === 'reading_focus') {
    return (
      <span
        aria-hidden="true"
        data-testid="mascot-mood-expression"
        data-mascot-mood={mood}
        title={MASCOT_MOOD_META[mood].label}
        className={`pointer-events-none absolute z-30 ${sizeClass} animate-mascot-mood-float`}
      >
        <svg viewBox="0 0 32 32" className="w-full h-full overflow-visible">
          <circle
            cx="16"
            cy="16"
            r="13"
            fill="#FAF5E8"
            stroke="#231B15"
            strokeWidth="2.4"
          />
          {/* Tiny open book pages in forest green & warm gold */}
          <path
            d="M8.5 13.5 C11.5 12 14.2 12.6 16 14.3 C17.8 12.6 20.5 12 23.5 13.5 L23.5 21.5 C20.5 20.2 17.8 20.8 16 22.3 C14.2 20.8 11.5 20.2 8.5 21.5 Z"
            fill="#145338"
            stroke="#231B15"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <line
            x1="16"
            y1="14.2"
            x2="16"
            y2="22"
            stroke="#F5CE52"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          {/* Subtle focus spark above book */}
          <path
            d="M16 6.2 L17.1 8.9 L19.8 10 L17.1 11.1 L16 13.8 L14.9 11.1 L12.2 10 L14.9 8.9 Z"
            fill="#F5CE52"
            stroke="#231B15"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  if (mood === 'streak_fire') {
    return (
      <span
        aria-hidden="true"
        data-testid="mascot-mood-expression"
        data-mascot-mood={mood}
        title={MASCOT_MOOD_META[mood].label}
        className={`pointer-events-none absolute z-30 ${sizeClass} animate-mascot-mood-float`}
      >
        <svg viewBox="0 0 32 32" className="w-full h-full overflow-visible">
          <circle
            cx="16"
            cy="16"
            r="13"
            fill="#FFF7DF"
            stroke="#231B15"
            strokeWidth="2.4"
          />
          {/* Editorial flame crest */}
          <path
            d="M16.5 6.5 C19.5 10.2 23 12.6 22.6 17.6 C22.3 21.5 19.5 24.4 16 24.4 C12.4 24.4 9.6 21.6 9.5 17.8 C9.4 15 10.9 12.6 12.4 11 C12.3 12.7 13.1 13.7 14 14.1 C13.7 11.3 14.7 8.6 16.5 6.5 Z"
            fill="#D63B27"
            stroke="#231B15"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M16 13.8 C17.8 15.8 19.2 17.4 18.9 19.8 C18.7 21.6 17.5 22.8 16 22.8 C14.5 22.8 13.3 21.6 13.2 19.9 C13.1 17.9 14.4 15.8 16 13.8 Z"
            fill="#F5CE52"
          />
        </svg>
      </span>
    );
  }

  if (mood === 'celebrating') {
    return (
      <span
        aria-hidden="true"
        data-testid="mascot-mood-expression"
        data-mascot-mood={mood}
        title={MASCOT_MOOD_META[mood].label}
        className={`pointer-events-none absolute z-30 ${sizeClass} animate-mascot-mood-float`}
      >
        <svg viewBox="0 0 32 32" className="w-full h-full overflow-visible">
          {/* Primary golden starburst */}
          <path
            d="M16 4.5 L18.9 12.1 L26.5 15 L18.9 17.9 L16 25.5 L13.1 17.9 L5.5 15 L13.1 12.1 Z"
            fill="#F5CE52"
            stroke="#231B15"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Secondary emerald and coral celebratory sparks */}
          <circle cx="25.5" cy="7.5" r="2.6" fill="#145338" stroke="#231B15" strokeWidth="1.5" />
          <circle cx="7.5" cy="24.5" r="2.2" fill="#D63B27" stroke="#231B15" strokeWidth="1.4" />
        </svg>
      </span>
    );
  }

  // sleepy_nudge
  return (
    <span
      aria-hidden="true"
      data-testid="mascot-mood-expression"
      data-mascot-mood={mood}
      title={MASCOT_MOOD_META[mood].label}
      className={`pointer-events-none absolute z-30 ${sizeClass} animate-mascot-mood-sleepy`}
    >
      <svg viewBox="0 0 32 32" className="w-full h-full overflow-visible">
        <circle
          cx="16"
          cy="16"
          r="13"
          fill="#EEF2F7"
          stroke="#231B15"
          strokeWidth="2.3"
        />
        {/* Warm crescent + gentle Z drift */}
        <path
          d="M18.6 9.8 A6.6 6.6 0 1 0 22.8 19.6 A5.2 5.2 0 1 1 18.6 9.8 Z"
          fill="#F5CE52"
          stroke="#231B15"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M18.8 11.2 H23.2 L19.2 15.6 H23.4"
          fill="none"
          stroke="#231B15"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
};

/**
 * Core free-silhouette sticker mascot renderer.
 * Renders the animal with zero square/circular backing box and zero automatic
 * free pins attached to the artwork, wrapped in a die-cut colored sticker
 * contour + dark #231B15 ink outline and solid bottom shadow.
 */
export interface MascotStickerSilhouetteProps {
  pawnId: PawnId;
  contourColor?: string;
  sizeClassName?: string;
  filterSize?: 'xs' | 'sm' | 'md' | 'lg';
  /** @deprecated Automatic free pawn pins were removed; kept optional for prop compatibility */
  badges?: PawnBadgeSummary;
  /** @deprecated Automatic free pawn pins were removed; kept optional for prop compatibility */
  compactPins?: boolean;
  /** Optional explicit selective color variants (overrides player's equipped variants for live shop previews) */
  colorVariants?: readonly PawnColorCosmeticId[];
  /** When false, ignores the current player's equipped colors, accessory & mood (used for other club members) */
  usePlayerColorVariants?: boolean;
  /** Optional explicit bust accessory override (`null` hides accessory; `undefined` inherits player's equipped accessory when allowed) */
  accessoryId?: CoinCosmeticId | null;
  /** Optional explicit dynamic expression mood (`undefined` inherits current player's in-memory mood when usePlayerColorVariants is true) */
  mood?: MascotMood;
  className?: string;
}

export const MascotStickerSilhouette: React.FC<
  MascotStickerSilhouetteProps
> = ({
  pawnId,
  contourColor = '#FAF5E8',
  sizeClassName = 'w-14 h-14',
  filterSize = 'md',
  colorVariants,
  usePlayerColorVariants = true,
  accessoryId,
  mood,
  className = '',
}) => {
  const pawn = getPawnDefinition(pawnId);
  const {
    equippedAccessoryId: contextAccessoryId,
    mascotMood: contextMood,
  } = useContext(MascotColorContext);
  const resolvedVariants = useResolvedPawnColorVariants(
    pawn.id,
    colorVariants,
    usePlayerColorVariants
  );
  const resolvedAccessoryId =
    accessoryId !== undefined
      ? accessoryId
      : usePlayerColorVariants
      ? contextAccessoryId
      : null;
  const resolvedMood: MascotMood =
    mood !== undefined
      ? mood
      : usePlayerColorVariants
      ? contextMood
      : 'neutral';
  const { innerFilter, outerFilter } = buildStickerSilhouetteFilters(
    contourColor,
    filterSize
  );

  return (
    <div
      role="img"
      aria-label={pawn.name}
      data-mascot-framing="bust"
      data-mascot-mood={resolvedMood}
      className={`relative shrink-0 select-none flex items-end justify-center ${sizeClassName} ${className}`}
    >
      <div
        className="w-full h-full flex items-end justify-center"
        style={{ filter: outerFilter }}
      >
        <MascotImage
          pawnId={pawn.id}
          alt={pawn.name}
          colorVariants={resolvedVariants}
          style={{ filter: innerFilter }}
          className="w-full h-full object-contain object-bottom"
        />
      </div>
      {resolvedAccessoryId && (
        <MascotBustAccessoryOverlay
          pawnId={pawn.id}
          accessoryId={resolvedAccessoryId}
          compact={filterSize === 'xs' || filterSize === 'sm'}
        />
      )}
      {resolvedMood !== 'neutral' && (
        <MascotMoodExpressionOverlay
          mood={resolvedMood}
          compact={filterSize === 'xs' || filterSize === 'sm'}
        />
      )}
    </div>
  );
};

interface MascotIllustrationProps {
  pawnId: PawnId;
  className?: string;
  /** Renders the crisp free-silhouette sticker contour */
  dieCut?: boolean;
  contourColor?: string;
  badges?: PawnBadgeSummary;
  colorVariants?: readonly PawnColorCosmeticId[];
  mood?: MascotMood;
}

/**
 * 1. FULL CHARACTER ARTWORK (Seleção de personagem e destaques)
 * Uses free-silhouette sticker contour without any closed square/circular frame.
 */
export const CharacterFullArtwork: React.FC<MascotIllustrationProps> = ({
  pawnId,
  className = 'w-full h-full',
  dieCut = true,
  contourColor = '#FAF5E8',
  badges,
  colorVariants,
  mood,
}) => {
  const pawn = getPawnDefinition(pawnId);
  const resolvedVariants = useResolvedPawnColorVariants(
    pawn.id,
    colorVariants,
    true
  );

  if (!dieCut) {
    return (
      <div
        role="img"
        aria-label={pawn.name}
        className={`flex items-center justify-center ${className}`}
      >
        <MascotImage
          pawnId={pawn.id}
          alt={pawn.name}
          colorVariants={resolvedVariants}
        />
      </div>
    );
  }

  return (
    <MascotStickerSilhouette
      pawnId={pawn.id}
      contourColor={contourColor}
      sizeClassName={className}
      filterSize="lg"
      badges={badges}
      colorVariants={resolvedVariants}
      mood={mood}
    />
  );
};

/**
 * 2. COMPACT STICKER AVATAR (Perfil, TopNav, DesktopSidebarNav, Clubes e Rankings)
 * Renders the mascot in free sticker silhouette (zero closed square/circle box),
 * using the player's individual contour color when provided.
 */
export const CharacterBustAvatar: React.FC<{
  pawnId: PawnId;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  outlineColor?: string;
  isCurrentUser?: boolean;
  badges?: PawnBadgeSummary;
  colorVariants?: readonly PawnColorCosmeticId[];
  mood?: MascotMood;
  className?: string;
}> = ({
  pawnId,
  size = 'md',
  outlineColor,
  isCurrentUser = false,
  badges,
  colorVariants,
  mood,
  className = '',
}) => {
  const resolvedContour =
    outlineColor ?? (isCurrentUser ? CURRENT_USER_PAWN_COLOR.contourHex : '#FAF5E8');

  const sizeMap = {
    sm: { box: 'w-9 h-9', filter: 'xs' as const },
    md: { box: 'w-11 h-11', filter: 'sm' as const },
    lg: { box: 'w-16 h-16', filter: 'md' as const },
    xl: { box: 'w-24 h-24', filter: 'lg' as const },
  }[size];

  return (
    <MascotStickerSilhouette
      pawnId={pawnId}
      contourColor={resolvedContour}
      sizeClassName={sizeMap.box}
      filterSize={sizeMap.filter}
      badges={size === 'lg' || size === 'xl' ? badges : undefined}
      compactPins={size !== 'xl'}
      colorVariants={colorVariants}
      usePlayerColorVariants={isCurrentUser}
      mood={mood}
      className={className}
    />
  );
};

/**
 * 3. BOARD PAWN STANDEE (Peão em silhueta livre estilo adesivo no tabuleiro/trilha)
 * Free-silhouette animal cutout with individual player contour color, tactile bottom
 * shadow, collectible progress pins, and clean nameplate at the base.
 */
export interface BoardPawnStandeeProps {
  pawnId: PawnId;
  isMoving?: boolean;
  isCelebrating?: boolean;
  isRecentlyMoved?: boolean;
  isCurrentUser?: boolean;
  playerName?: string;
  /** Individual sticker contour color (golden #F5CE52 for current user, distinct editorial palette per club friend) */
  outlineColor?: string;
  /** Derived collectible progress pins displayed discreetly on the silhouette rim */
  badges?: PawnBadgeSummary;
  /** Optional explicit equipped frame rendered as a low editorial pedestal under the pawn */
  equippedFrameId?: CoinCosmeticId | null;
  /** Optional explicit bust accessory worn discreetly on the pawn's neck/chest */
  equippedAccessoryId?: CoinCosmeticId | null;
  lapNumber?: number;
  showLapBadge?: boolean;
  slotIndex?: number;
  slotCount?: number;
  ariaLabel?: string;
  ariaExpanded?: boolean;
  isCurrentTileTrigger?: boolean;
  onClick?: () => void;
}

export const BoardPawnStandee: React.FC<BoardPawnStandeeProps> = ({
  pawnId,
  isMoving = false,
  isCelebrating = false,
  isRecentlyMoved = false,
  isCurrentUser = true,
  playerName,
  outlineColor,
  badges,
  equippedFrameId,
  equippedAccessoryId,
  lapNumber,
  showLapBadge = false,
  slotIndex = 0,
  slotCount = 1,
  ariaLabel,
  ariaExpanded,
  isCurrentTileTrigger = false,
  onClick,
}) => {
  const pawn = getPawnDefinition(pawnId);
  const isPremiumChar = isPremiumPawnId(pawn.id);
  const {
    equippedFrameId: contextFrameId,
    equippedAccessoryId: contextAccessoryId,
  } = useContext(MascotColorContext);
  const trailCosmetics = resolveTrailPawnCosmetics({
    isCurrentUser,
    equippedFrameId,
    equippedAccessoryId,
    contextFrameId,
    contextAccessoryId,
  });
  const contourColor = isCurrentUser
    ? CURRENT_USER_PAWN_COLOR.contourHex
    : outlineColor ?? '#D63B27';

  const isMulti = slotCount > 1;
  const isCrowded = slotCount >= 3;
  const isInteractive = Boolean(onClick);
  const fullName = playerName?.trim() || pawn.name;
  const shortLabel = formatPawnShortLabel(fullName, isCurrentUser, isCrowded);

  // Subtle tabletop fan arc when multiple pawns share the same tile
  const centerIdx = (slotCount - 1) / 2;
  const deltaFromCenter = slotIndex - centerIdx;
  const fanRotateDeg = isMulti ? deltaFromCenter * (isCrowded ? 5 : 4) : 0;
  const fanArcY = isMulti ? Math.abs(deltaFromCenter) * (isCrowded ? 3 : 2) : 0;

  const silhouetteSizeClass = isCrowded
    ? isCurrentUser
      ? 'w-11 h-11'
      : 'w-10 h-10'
    : isMulti
    ? isCurrentUser
      ? 'w-12 h-12'
      : 'w-11 h-11'
    : isCurrentUser
    ? 'w-[58px] h-[58px]'
    : 'w-[50px] h-[50px]';

  const innerContent = (
    <div
      style={{
        transform:
          fanArcY !== 0 ? `translateY(${fanArcY}px)` : undefined,
      }}
      className={`relative flex flex-col items-center transition-transform duration-150 ${
        isMoving
          ? '-translate-y-3.5 scale-110 -rotate-3'
          : isCelebrating
          ? 'animate-pawn-celebrate'
          : isInteractive
          ? 'translate-y-0 scale-100 group-hover:-translate-y-1 group-hover:scale-105'
          : 'translate-y-0 scale-100'
      }`}
    >
      {/* Subtle Live Arrival / Celebration Pulse Ring under the silhouette */}
      {(isCelebrating || isRecentlyMoved) && (
        <span
          aria-hidden="true"
          style={{
            borderColor: isCelebrating ? '#F5CE52' : contourColor,
          }}
          className="absolute inset-x-1 bottom-3.5 h-8 rounded-full border-2 bg-[#F5CE52]/15 animate-pulse pointer-events-none"
        />
      )}

      {/* Free-Silhouette Die-Cut Sticker Mascot (zero overlaid accessories on characters) */}
      <div
        className="relative z-20 flex items-center justify-center"
        style={{
          transform: fanRotateDeg !== 0 ? `rotate(${fanRotateDeg}deg)` : undefined,
        }}
      >
        <MascotStickerSilhouette
          pawnId={pawn.id}
          contourColor={contourColor}
          sizeClassName={silhouetteSizeClass}
          filterSize={isCrowded ? 'sm' : isCurrentUser ? 'md' : 'sm'}
          badges={badges}
          compactPins={isMulti}
          usePlayerColorVariants={isCurrentUser}
          accessoryId={trailCosmetics.accessoryId}
          mood={isCelebrating ? 'celebrating' : isCurrentUser ? undefined : 'neutral'}
        />
      </div>

      {/* Equipped Frame Pedestal Base OR Tactile Ground Contact Shadow (strictly beneath mascot) */}
      {trailCosmetics.frameId ? (
        <PawnFramePedestal
          frameId={trailCosmetics.frameId}
          size={isCrowded ? 'xs' : isMulti ? 'sm' : 'md'}
          isMoving={isMoving}
        />
      ) : isPremiumChar ? (
        <span
          aria-hidden="true"
          data-testid="board-pawn-premium-base-glint"
          className={`relative z-0 -mt-1.5 rounded-full border border-[#231B15]/70 bg-gradient-to-r from-[#B47608] via-[#F5CE52] to-[#B47608] shadow-[0_1.5px_2px_rgba(35,27,21,0.35)] transition-all duration-150 ${
            isMoving
              ? 'w-7 h-1.5 opacity-60'
              : isMulti
              ? 'w-9 h-[6px] opacity-90'
              : 'w-11 h-[7px] opacity-95'
          }`}
        />
      ) : (
        <span
          aria-hidden="true"
          className={`relative z-0 -mt-1.5 rounded-full bg-[#231B15]/35 blur-[1px] transition-all duration-150 ${
            isMoving
              ? 'w-6 h-1.5 opacity-45'
              : isMulti
              ? 'w-8 h-2 opacity-70'
              : 'w-10 h-2 opacity-75'
          }`}
        />
      )}

      {/* Crisp Legible Nameplate at the Base of the Pawn (never overlaps PawnFramePedestal) */}
      <div
        className={`relative z-30 inline-flex items-center gap-0.5 ${
          trailCosmetics.frameId ? 'mt-0.5' : '-mt-0.5'
        }`}
      >
        <span
          title={isCurrentUser ? `${fullName} (Você)` : fullName}
          data-testid={isCurrentUser ? 'board-pawn-self-label' : 'board-pawn-friend-label'}
          data-premium-pawn={isPremiumChar ? 'true' : 'false'}
          className={`px-1.5 py-[2px] rounded-md border-[1.5px] border-[#231B15] leading-none shadow-[0_1.5px_0_#231B15] inline-flex items-center gap-1 whitespace-nowrap ${
            isCurrentUser
              ? 'bg-[#F5CE52] text-[#231B15] text-[9.5px] font-extrabold'
              : 'bg-[#FAF5E8]/95 text-[#231B15] text-[9px] font-bold'
          }`}
        >
          {!isCurrentUser && (
            <span
              aria-hidden="true"
              style={{ backgroundColor: contourColor }}
              className="w-2 h-2 rounded-full border border-[#231B15] shrink-0"
            />
          )}
          {isPremiumChar && (
            <Crown
              aria-hidden="true"
              className={`w-2.5 h-2.5 shrink-0 ${
                isCurrentUser ? 'text-[#231B15]' : 'text-[#9A6305]'
              }`}
              strokeWidth={2.5}
            />
          )}
          <span className="truncate max-w-[66px]">{shortLabel}</span>
          {showLapBadge && typeof lapNumber === 'number' && lapNumber >= 1 && (
            <span className="px-1 py-[1px] rounded bg-[#145338] text-[#FAF5E8] text-[8px] font-mono leading-none shrink-0">
              V{lapNumber}
            </span>
          )}
        </span>
      </div>
    </div>
  );

  const wrapperStyle: React.CSSProperties = {
    zIndex: isCurrentUser ? 30 : 20 - slotIndex,
  };

  if (isInteractive) {
    const resolvedAriaLabel =
      ariaLabel ??
      (isCurrentUser
        ? `Abrir ações na casa atual (${fullName})`
        : `Ver explorador do clube ${fullName}${
            typeof lapNumber === 'number' ? `, Volta ${lapNumber}` : ''
          }`);
    return (
      <button
        type="button"
        data-premium-pawn={isPremiumChar ? 'true' : 'false'}
        data-current-tile-trigger={isCurrentTileTrigger ? 'true' : undefined}
        onClick={(e) => {
          e.stopPropagation();
          onClick?.();
        }}
        aria-label={resolvedAriaLabel}
        aria-expanded={ariaExpanded}
        aria-haspopup={isCurrentTileTrigger ? 'dialog' : undefined}
        style={wrapperStyle}
        className="group relative shrink-0 flex flex-col items-center pointer-events-auto select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52] rounded-xl"
      >
        {innerContent}
      </button>
    );
  }

  return (
    <div
      data-premium-pawn={isPremiumChar ? 'true' : 'false'}
      style={wrapperStyle}
      className="relative shrink-0 flex flex-col items-center pointer-events-none select-none"
    >
      {innerContent}
    </div>
  );
};

/**
 * Reusable Physical Tabletop Character Selection Grid
 * Shared by OnboardingView and ProfileView with free-silhouette sticker mascots
 * and live tabletop pawn preview.
 */
export const CharacterSelectionGrid: React.FC<{
  selectedPawnId: PawnId;
  onSelect: (pawnId: PawnId) => void;
  compact?: boolean;
  /** @deprecated Automatic free pawn pins were removed; kept optional for prop compatibility */
  badges?: PawnBadgeSummary;
  /** @deprecated Legacy prop kept optional for compatibility */
  playerName?: string;
  /** @deprecated Large trail preview box was replaced by a concise inline note */
  showPawnPreview?: boolean;
  /** @deprecated Automatic free pawn badge legend was removed; kept optional for prop compatibility */
  showBadgeLegend?: boolean;
  planTier?: UserPlanTier;
  onRequestPremium?: (feature: PremiumFeatureKey, contextLabel?: string) => void;
}> = ({
  selectedPawnId,
  onSelect,
  compact = false,
  planTier = 'free',
  onRequestPremium,
}) => {
  return (
    <div className="space-y-3">
      {/* 6 Mascot Cards (4 Free + 2 Premium Exclusive — Free-Silhouette Sticker Style) */}
      <div
        className={
          compact
            ? 'grid grid-cols-3 gap-2 sm:gap-3'
            : 'grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4'
        }
      >
        {ALL_PAWNS.map((pawn) => {
          const isPremiumChar = isPremiumPawnId(pawn.id);
          const isLocked = !isPawnUnlockedForPlan(pawn.id, planTier);
          const isSelected = !isLocked && selectedPawnId === pawn.id;
          const theme = PAWN_VISUAL_THEME[pawn.id] ?? PAWN_VISUAL_THEME.owl;
          const stickerContour = isSelected
            ? CURRENT_USER_PAWN_COLOR.contourHex
            : '#FAF5E8';

          return (
            <button
              key={pawn.id}
              type="button"
              data-testid={`pawn-card-${pawn.id}`}
              data-premium-locked={isLocked ? 'true' : 'false'}
              data-premium-edition={isPremiumChar ? 'collector' : 'standard'}
              aria-pressed={isSelected}
              aria-disabled={isLocked ? undefined : false}
              onClick={() => {
                if (isLocked) {
                  onRequestPremium?.('premium_pawns', pawn.name);
                  return;
                }
                onSelect(pawn.id);
              }}
              className={`group relative flex flex-col text-left rounded-2xl border-2 border-[#231B15] dark:border-[#64766B] overflow-hidden transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#F5CE52] ${
                isSelected
                  ? 'bg-[#FAF5E8] dark:bg-[#1E2621] shadow-[0_3px_0_#231B15] dark:shadow-[0_3px_0_#080B09] ring-2 ring-[#F5CE52] -translate-y-0.5'
                  : isPremiumChar
                  ? 'bg-[#FAF3DE] dark:bg-[#2A2416] shadow-[0_3px_0_#231B15] dark:shadow-[0_3px_0_#080B09] ring-1 ring-[#D9A726]/70 hover:bg-[#FFFBF0] dark:hover:bg-[#332B1B] hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[0_1px_0_#231B15]'
                  : 'bg-[#F2EBD9] dark:bg-[#212A25] shadow-[0_2px_0_#231B15] dark:shadow-[0_2px_0_#080B09] hover:bg-[#FAF5E8] dark:hover:bg-[#28332D] hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[0_1px_0_#231B15]'
              }`}
            >
              {/* Top accent: crisp hairline in compact 3-col mode (zero squeezed text) or full archetype banner in onboarding */}
              {compact ? (
                <div
                  aria-hidden="true"
                  className="h-1.5 w-full border-b border-[#231B15]/20"
                  style={{
                    backgroundColor: isPremiumChar ? '#231B15' : theme.accentHex,
                  }}
                />
              ) : (
                <div
                  className="px-2.5 sm:px-3 py-1.5 border-b-2 border-[#231B15] flex items-center justify-between gap-1 text-[10px] sm:text-[11px] font-bold"
                  style={
                    isPremiumChar
                      ? {
                          backgroundColor: '#231B15',
                          color: '#F5CE52',
                        }
                      : {
                          backgroundColor: theme.accentHex,
                          color: theme.bannerTextHex,
                        }
                  }
                >
                  <span className="inline-flex items-center gap-1 leading-tight">
                    {isPremiumChar && (
                      <Crown
                        className="w-3 h-3 shrink-0 text-[#F5CE52]"
                        aria-hidden="true"
                      />
                    )}
                    <span>{pawn.archetype}</span>
                  </span>
                  {isSelected ? (
                    <span className="w-4 h-4 rounded-full bg-[#F5CE52] text-[#231B15] border border-[#231B15] flex items-center justify-center shrink-0">
                      <Check className="w-2.5 h-2.5" strokeWidth={3.5} />
                    </span>
                  ) : isPremiumChar ? (
                    <span
                      className={`px-1.5 py-0.5 rounded-md border border-[#F5CE52]/70 text-[9.5px] font-extrabold inline-flex items-center gap-0.5 shrink-0 ${
                        isLocked
                          ? 'bg-[#352A21] text-[#F5CE52]'
                          : 'bg-[#F5CE52] text-[#231B15] border-[#231B15]'
                      }`}
                    >
                      {isLocked ? (
                        <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Crown className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>Premium</span>
                    </span>
                  ) : null}
                </div>
              )}

              {/* Open Parchment Tabletop Stage — Mascot in Free Sticker Silhouette */}
              <div
                className={`relative w-full flex flex-col items-center justify-center border-b border-[#231B15]/14 dark:border-[#8FA396]/25 ${
                  isPremiumChar
                    ? 'bg-gradient-to-b from-[#FFFDF4] via-[#FAF2DA] to-[#F2E4BE] dark:from-[#2F2818] dark:via-[#262115] dark:to-[#1E1A11]'
                    : isSelected
                    ? 'bg-[#FAF5E8] dark:bg-[#1E2621]'
                    : 'bg-[#F7F1E2] dark:bg-[#1B221E]'
                } ${compact ? 'h-20 sm:h-24 p-2' : 'h-32 sm:h-40 p-2.5 sm:p-3'}`}
                style={{
                  backgroundImage: isPremiumChar
                    ? 'radial-gradient(rgba(180, 118, 8, 0.11) 1px, transparent 0)'
                    : 'radial-gradient(rgba(35, 27, 21, 0.06) 1px, transparent 0)',
                  backgroundSize: '12px 12px',
                }}
              >
                {/* Compact corner status badge (Selected check or Premium lock/crown) */}
                {compact && isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 z-20 w-5 h-5 rounded-full bg-[#145338] text-[#FAF5E8] border border-[#231B15] flex items-center justify-center"
                  >
                    <Check className="w-3 h-3" strokeWidth={3.2} />
                  </span>
                )}

                {!isSelected && isLocked && (
                  <span
                    aria-hidden="true"
                    className={`absolute ${compact ? 'top-1.5 right-1.5 w-5 h-5' : 'top-2 right-2 w-6 h-6'} z-20 rounded-full border border-[#231B15] bg-[#FAF5E8] text-[#9A6305] shadow-[0_1px_0_#231B15] flex items-center justify-center`}
                  >
                    <Lock className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                  </span>
                )}

                {compact && isPremiumChar && !isLocked && !isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 z-20 w-5 h-5 rounded-full border border-[#231B15] bg-[#F5CE52] text-[#231B15] flex items-center justify-center"
                  >
                    <Crown className="w-2.5 h-2.5" />
                  </span>
                )}

                <div
                  className={`relative z-10 flex items-end justify-center transition-transform duration-200 ${
                    isSelected
                      ? 'scale-105 animate-mascot-select'
                      : 'group-hover:scale-105'
                  }`}
                >
                  <MascotStickerSilhouette
                    pawnId={pawn.id}
                    contourColor={
                      isSelected
                        ? CURRENT_USER_PAWN_COLOR.contourHex
                        : isPremiumChar
                        ? '#F5CE52'
                        : stickerContour
                    }
                    sizeClassName={
                      compact
                        ? 'w-[60px] h-[60px] sm:w-[74px] sm:h-[74px]'
                        : 'w-[94px] h-[94px] sm:w-[110px] sm:h-[110px]'
                    }
                    filterSize="lg"
                    accessoryId={isSelected ? undefined : null}
                    mood="neutral"
                  />
                </div>
                <span
                  aria-hidden="true"
                  className={`mt-0.5 h-1 rounded-full ${
                    isPremiumChar
                      ? 'w-11 bg-[#B47608]/35'
                      : 'w-10 bg-[#231B15]/15 blur-[1px]'
                  }`}
                />
              </div>

              {/* Character Name & Clean Status Note Below Art (zero ugly truncation) */}
              <div
                className={`flex-1 flex flex-col justify-between ${
                  compact
                    ? 'px-2 py-2 text-center items-center'
                    : 'px-2.5 sm:px-3 py-2 text-left'
                } ${
                  isSelected
                    ? 'bg-[#FAF5E8] dark:bg-[#1E2621]'
                    : isPremiumChar
                    ? 'bg-[#F7ECD1] dark:bg-[#2A2416]'
                    : 'bg-[#F2EBD9] dark:bg-[#212A25]'
                }`}
              >
                <div className="w-full">
                  <h3
                    className={`font-display font-bold text-[#231B15] dark:text-[#F5EFE1] leading-tight break-words ${
                      compact ? 'text-[11px] sm:text-xs' : 'text-sm'
                    }`}
                  >
                    {pawn.name}
                  </h3>
                  {!compact && (
                    <p className="text-[11px] sm:text-xs text-[#5C4C40] dark:text-[#C9C0AE] mt-1 leading-snug line-clamp-3">
                      {pawn.trait}
                    </p>
                  )}
                </div>

                {compact ? (
                  <div className="mt-1">
                    {isSelected ? (
                      <p
                        data-testid="selected-pawn-trail-note"
                        className="text-[10px] sm:text-[11px] font-bold text-[#145338] leading-tight"
                      >
                        Em uso
                      </p>
                    ) : isLocked ? (
                      <p className="text-[10px] sm:text-[11px] font-bold text-[#9A6305] leading-tight inline-flex items-center justify-center gap-0.5">
                        <Crown className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        <span>Premium</span>
                      </p>
                    ) : isPremiumChar ? (
                      <p className="text-[10px] sm:text-[11px] font-semibold text-[#9A6305] leading-tight">
                        Especial
                      </p>
                    ) : (
                      <p className="text-[10px] sm:text-[11px] font-medium text-[#5C4C40] leading-tight">
                        Livre
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                    {isSelected && (
                      <p
                        data-testid="selected-pawn-trail-note"
                        className="text-[11px] font-semibold text-[#145338] mt-1 leading-snug"
                      >
                        {isPremiumChar
                          ? 'Edição Especial em uso · destaque dourado na trilha.'
                          : 'Seu peão · destaque dourado na trilha (membros do clube usam cores distintas).'}
                      </p>
                    )}
                    {!isSelected && isPremiumChar && !isLocked && (
                      <p className="text-[11px] font-semibold text-[#9A6305] mt-1 leading-snug">
                        Edição Especial · 2 variações de cor combináveis.
                      </p>
                    )}
                    {isLocked && (
                      <p className="text-[11px] font-bold text-[#9A6305] mt-1 inline-flex items-center gap-1 leading-snug">
                        <Crown className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>Edição Especial Premium</span>
                      </p>
                    )}
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
