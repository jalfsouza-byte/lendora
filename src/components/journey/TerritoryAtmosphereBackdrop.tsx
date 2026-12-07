import React from 'react';

export type TerritoryAtmosphereVariant = 1 | 2 | 3 | 4;

export interface TerritoryAtmosphereTheme {
  territoryId: 1 | 2 | 3 | 4;
  name: string;
  surfaceRgba: string;
  washPrimary: string;
  washSecondary: string;
  warmGlow: string;
  silhouetteFar: string;
  silhouetteMid: string;
  silhouetteNear: string;
  lineTint: string;
  softInk: string;
  accentSoft: string;
  accentWarm: string;
  accentLight: string;
}

const TERRITORY_ATMOSPHERE_THEMES: Record<1 | 2 | 3 | 4, TerritoryAtmosphereTheme> = {
  // Território 1 (1–40): Bosques / Manhã — luz solar filtrada, colinas, copas e vaga-lumes suaves
  1: {
    territoryId: 1,
    name: 'Bosques da Manhã',
    surfaceRgba: 'rgba(242, 246, 234, 0.44)',
    washPrimary: 'rgba(127, 176, 105, 0.16)',
    washSecondary: 'rgba(21, 122, 75, 0.09)',
    warmGlow: 'rgba(245, 206, 82, 0.22)',
    silhouetteFar: '#C8DCBA',
    silhouetteMid: '#AFCB9D',
    silhouetteNear: '#8FB57E',
    lineTint: '#5B8754',
    softInk: '#3D6347',
    accentSoft: '#7FB069',
    accentWarm: '#E7C25B',
    accentLight: '#FAF5E8',
  },
  // Território 2 (41–80): Arquivo / Pergaminhos — arcos, estantes recuadas, luz quente de lamparina
  2: {
    territoryId: 2,
    name: 'Arquivo dos Pergaminhos',
    surfaceRgba: 'rgba(248, 241, 225, 0.44)',
    washPrimary: 'rgba(201, 158, 92, 0.18)',
    washSecondary: 'rgba(154, 99, 18, 0.09)',
    warmGlow: 'rgba(245, 206, 82, 0.24)',
    silhouetteFar: '#EBD9B7',
    silhouetteMid: '#DEC394',
    silhouetteNear: '#C9A46B',
    lineTint: '#9C7338',
    softInk: '#6E4F26',
    accentSoft: '#C99E5C',
    accentWarm: '#E5B24A',
    accentLight: '#FAF5E8',
  },
  // Território 3 (81–120): Costa / Cartografia — linhas náuticas, promontórios, farol e brisa marinha
  3: {
    territoryId: 3,
    name: 'Costa da Cartografia',
    surfaceRgba: 'rgba(238, 242, 248, 0.44)',
    washPrimary: 'rgba(143, 163, 201, 0.18)',
    washSecondary: 'rgba(28, 86, 217, 0.08)',
    warmGlow: 'rgba(245, 206, 82, 0.18)',
    silhouetteFar: '#D4DFEE',
    silhouetteMid: '#B9C9E3',
    silhouetteNear: '#94ACD3',
    lineTint: '#5E7CAD',
    softInk: '#435C8A',
    accentSoft: '#8FA3C9',
    accentWarm: '#E7C563',
    accentLight: '#FAF5E8',
  },
  // Território 4 (121–160): Cume / Lareira Estelar — picos, observatório, constelações e brasas douradas
  4: {
    territoryId: 4,
    name: 'Cume da Lareira Estelar',
    surfaceRgba: 'rgba(251, 242, 223, 0.44)',
    washPrimary: 'rgba(224, 122, 95, 0.15)',
    washSecondary: 'rgba(184, 50, 32, 0.08)',
    warmGlow: 'rgba(245, 206, 82, 0.26)',
    silhouetteFar: '#F0D7B4',
    silhouetteMid: '#E6BE96',
    silhouetteNear: '#D79A7A',
    lineTint: '#A65944',
    softInk: '#7E3C2D',
    accentSoft: '#E08B6B',
    accentWarm: '#F0C752',
    accentLight: '#FAF5E8',
  },
};

export function normalizeTerritoryAtmosphereId(territoryId: number): 1 | 2 | 3 | 4 {
  if (territoryId === 1 || territoryId === 2 || territoryId === 3 || territoryId === 4) {
    return territoryId;
  }
  return 1;
}

export function normalizeAtmosphereVariant(
  segmentIndexInTerritory: number
): TerritoryAtmosphereVariant {
  const mod = ((((segmentIndexInTerritory - 1) % 4) + 4) % 4) + 1;
  return mod as TerritoryAtmosphereVariant;
}

const TERRITORY_ATMOSPHERE_DARK_THEMES: Record<1 | 2 | 3 | 4, TerritoryAtmosphereTheme> = {
  1: {
    territoryId: 1,
    name: 'Bosques da Manhã',
    surfaceRgba: 'rgba(18, 25, 21, 0.56)',
    washPrimary: 'rgba(98, 211, 154, 0.11)',
    washSecondary: 'rgba(22, 94, 64, 0.14)',
    warmGlow: 'rgba(245, 206, 82, 0.12)',
    silhouetteFar: '#1D2B23',
    silhouetteMid: '#24362C',
    silhouetteNear: '#2C4236',
    lineTint: '#62D39A',
    softInk: '#8BB89E',
    accentSoft: '#4E8F6B',
    accentWarm: '#E5BE52',
    accentLight: '#F5EFE1',
  },
  2: {
    territoryId: 2,
    name: 'Arquivo dos Pergaminhos',
    surfaceRgba: 'rgba(18, 24, 21, 0.56)',
    washPrimary: 'rgba(201, 158, 92, 0.11)',
    washSecondary: 'rgba(154, 99, 18, 0.10)',
    warmGlow: 'rgba(245, 206, 82, 0.13)',
    silhouetteFar: '#24221C',
    silhouetteMid: '#2E2B22',
    silhouetteNear: '#3B3629',
    lineTint: '#D7B26E',
    softInk: '#C4B18A',
    accentSoft: '#9A7844',
    accentWarm: '#E5BE52',
    accentLight: '#F5EFE1',
  },
  3: {
    territoryId: 3,
    name: 'Costa da Cartografia',
    surfaceRgba: 'rgba(17, 23, 27, 0.56)',
    washPrimary: 'rgba(130, 183, 255, 0.11)',
    washSecondary: 'rgba(31, 86, 214, 0.10)',
    warmGlow: 'rgba(245, 206, 82, 0.11)',
    silhouetteFar: '#1B252E',
    silhouetteMid: '#22303C',
    silhouetteNear: '#2A3B4A',
    lineTint: '#82B7FF',
    softInk: '#93B2CF',
    accentSoft: '#5A7FA3',
    accentWarm: '#E5BE52',
    accentLight: '#F5EFE1',
  },
  4: {
    territoryId: 4,
    name: 'Cume da Lareira Estelar',
    surfaceRgba: 'rgba(21, 20, 19, 0.58)',
    washPrimary: 'rgba(255, 138, 122, 0.11)',
    washSecondary: 'rgba(184, 50, 32, 0.10)',
    warmGlow: 'rgba(245, 206, 82, 0.14)',
    silhouetteFar: '#27201E',
    silhouetteMid: '#332825',
    silhouetteNear: '#40322E',
    lineTint: '#F09B8A',
    softInk: '#C99E93',
    accentSoft: '#A86556',
    accentWarm: '#F0C752',
    accentLight: '#F5EFE1',
  },
};

function isDarkAtmosphereActive(): boolean {
  if (typeof document === 'undefined' || !document.documentElement) return false;
  const root = document.documentElement;
  return root.classList.contains('dark') || root.getAttribute('data-theme') === 'dark';
}

export function getTerritoryAtmosphereTheme(
  territoryId: number
): TerritoryAtmosphereTheme {
  const id = normalizeTerritoryAtmosphereId(territoryId);
  return isDarkAtmosphereActive() ? TERRITORY_ATMOSPHERE_DARK_THEMES[id] : TERRITORY_ATMOSPHERE_THEMES[id];
}

export interface TerritoryAtmosphereBackdropProps {
  territoryId: number;
  segmentIndexInTerritory: number;
  isCurrentSegment?: boolean;
}

/**
 * Layer 2: Soft full-bleed distant terrain & architectural silhouettes.
 * Uses purely muted territory-tinted washes (no heavy #231B15 ink strokes)
 * so the background feels deep and atmospheric without competing with trail tokens.
 */
const DistantTerritorySilhouettes: React.FC<{
  territoryId: 1 | 2 | 3 | 4;
  variant: TerritoryAtmosphereVariant;
  theme: TerritoryAtmosphereTheme;
}> = ({ territoryId, variant, theme }) => {
  const flipped = variant === 2 || variant === 4;

  switch (territoryId) {
    case 1:
      return (
        <svg
          viewBox="0 0 360 920"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full opacity-[0.42]"
          aria-hidden="true"
        >
          {/* Upper gentle valley contours & sunlit meadow haze */}
          <path
            d={
              flipped
                ? 'M 0 132 Q 95 92 186 124 T 360 106 L 360 0 L 0 0 Z'
                : 'M 0 112 Q 84 146 178 114 T 360 132 L 360 0 L 0 0 Z'
            }
            fill={theme.silhouetteFar}
            opacity="0.45"
          />
          {/* Left flank distant rolling woodland hill + soft canopy mounds */}
          <path
            d="M 0 175 Q 58 192 78 260 Q 94 316 54 374 Q 24 418 0 438 Z"
            fill={theme.silhouetteFar}
            opacity="0.62"
          />
          <circle cx="24" cy="242" r="32" fill={theme.silhouetteMid} opacity="0.48" />
          <circle cx="54" cy="264" r="22" fill={theme.silhouetteMid} opacity="0.4" />
          <circle cx="12" cy="290" r="26" fill={theme.silhouetteNear} opacity="0.34" />

          {/* Right flank soft pine & oak grove silhouette */}
          <path
            d="M 360 400 Q 302 426 286 496 Q 272 562 312 628 Q 338 666 360 684 Z"
            fill={theme.silhouetteFar}
            opacity="0.62"
          />
          <path
            d="M 326 440 L 344 486 L 308 486 Z M 342 470 L 360 524 L 322 524 Z"
            fill={theme.silhouetteMid}
            opacity="0.46"
          />
          <circle cx="342" cy="566" r="30" fill={theme.silhouetteMid} opacity="0.42" />
          <circle cx="316" cy="592" r="20" fill={theme.silhouetteNear} opacity="0.32" />

          {/* Subtle meandering forest contour lines */}
          <path
            d="M -10 340 Q 90 315 175 346 T 370 330"
            fill="none"
            stroke={theme.lineTint}
            strokeWidth="1.2"
            strokeDasharray="4 8"
            opacity="0.28"
          />
          <path
            d="M -10 668 Q 110 642 204 676 T 370 658"
            fill="none"
            stroke={theme.lineTint}
            strokeWidth="1.2"
            strokeDasharray="5 9"
            opacity="0.26"
          />

          {/* Lower hillside horizon & soft fern bank */}
          <path
            d={
              flipped
                ? 'M 0 822 Q 92 786 192 818 T 360 794 L 360 920 L 0 920 Z'
                : 'M 0 806 Q 108 776 206 812 T 360 788 L 360 920 L 0 920 Z'
            }
            fill={theme.silhouetteFar}
            opacity="0.55"
          />
          <path
            d="M 0 864 Q 82 832 162 868 Q 252 900 360 854 L 360 920 L 0 920 Z"
            fill={theme.silhouetteMid}
            opacity="0.42"
          />
        </svg>
      );

    case 2:
      return (
        <svg
          viewBox="0 0 360 920"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full opacity-[0.42]"
          aria-hidden="true"
        >
          {/* Vaulted archive ceiling arches across top */}
          <path
            d="M 0 0 L 360 0 L 360 116 Q 300 66 240 116 Q 180 66 120 116 Q 60 66 0 116 Z"
            fill={theme.silhouetteFar}
            opacity="0.54"
          />
          <path
            d="M 0 118 Q 60 72 120 118 Q 180 72 240 118 Q 300 72 360 118"
            fill="none"
            stroke={theme.lineTint}
            strokeWidth="1.3"
            opacity="0.34"
          />

          {/* Recessed arched bookcase alcove on top-left breathing flank */}
          <path
            d="M 10 340 L 10 210 A 38 38 0 0 1 86 210 L 86 340 Z"
            fill={theme.silhouetteFar}
            opacity="0.6"
          />
          <g stroke={theme.silhouetteNear} strokeWidth="1.5" opacity="0.35">
            <line x1="16" y1="242" x2="80" y2="242" />
            <line x1="16" y1="274" x2="80" y2="274" />
            <line x1="16" y1="306" x2="80" y2="306" />
          </g>
          {/* Soft book-spine silhouettes inside alcove */}
          <g fill={theme.silhouetteMid} opacity="0.5">
            <rect x="20" y="218" width="7" height="22" rx="1" />
            <rect x="29" y="222" width="6" height="18" rx="1" />
            <rect x="38" y="216" width="8" height="24" rx="1" />
            <rect x="52" y="250" width="7" height="22" rx="1" />
            <rect x="61" y="254" width="6" height="18" rx="1" />
            <rect x="22" y="282" width="9" height="22" rx="1" />
            <rect x="34" y="286" width="6" height="18" rx="1" />
          </g>

          {/* Tall arched reading gallery window & column on mid-right flank */}
          <path
            d="M 278 632 L 278 468 A 36 36 0 0 1 350 468 L 350 632 Z"
            fill={theme.silhouetteFar}
            opacity="0.58"
          />
          <line
            x1="314"
            y1="436"
            x2="314"
            y2="632"
            stroke={theme.silhouetteMid}
            strokeWidth="2"
            opacity="0.45"
          />
          <line
            x1="280"
            y1="520"
            x2="348"
            y2="520"
            stroke={theme.silhouetteMid}
            strokeWidth="1.8"
            opacity="0.4"
          />
          <line
            x1="280"
            y1="576"
            x2="348"
            y2="576"
            stroke={theme.silhouetteMid}
            strokeWidth="1.8"
            opacity="0.4"
          />

          {/* Faint manuscript margin rules */}
          <line
            x1="18"
            y1="130"
            x2="18"
            y2="878"
            stroke={theme.lineTint}
            strokeWidth="1"
            strokeDasharray="3 7"
            opacity="0.26"
          />
          <line
            x1="342"
            y1="130"
            x2="342"
            y2="878"
            stroke={theme.lineTint}
            strokeWidth="1"
            strokeDasharray="3 7"
            opacity="0.26"
          />

          {/* Lower carved library balustrade silhouette */}
          <path
            d="M 0 832 Q 90 808 180 826 Q 270 844 360 818 L 360 920 L 0 920 Z"
            fill={theme.silhouetteFar}
            opacity="0.52"
          />
          <path
            d={
              flipped
                ? 'M 0 874 Q 110 852 220 872 T 360 860 L 360 920 L 0 920 Z'
                : 'M 0 864 Q 100 882 210 862 T 360 876 L 360 920 L 0 920 Z'
            }
            fill={theme.silhouetteMid}
            opacity="0.36"
          />
        </svg>
      );

    case 3:
      return (
        <svg
          viewBox="0 0 360 920"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full opacity-[0.44]"
          aria-hidden="true"
        >
          {/* Faint cartographic meridian & rhumb lines */}
          <g stroke={theme.lineTint} strokeWidth="0.95" opacity="0.24" fill="none">
            <line x1="0" y1="210" x2="360" y2="390" strokeDasharray="4 7" />
            <line x1="360" y1="180" x2="0" y2="540" strokeDasharray="4 8" />
            <line x1="0" y1="680" x2="360" y2="520" strokeDasharray="3 7" />
            <circle cx={flipped ? 286 : 74} cy="256" r="68" strokeDasharray="3 6" />
            <circle cx={flipped ? 286 : 74} cy="256" r="46" opacity="0.7" />
          </g>

          {/* Soft coastal headlands along upper-left & mid-right */}
          <path
            d="M 0 184 Q 56 196 86 244 Q 102 276 62 324 Q 32 356 0 374 Z"
            fill={theme.silhouetteFar}
            opacity="0.62"
          />
          <path
            d="M 360 414 Q 306 436 286 488 Q 272 532 308 584 Q 332 618 360 634 Z"
            fill={theme.silhouetteFar}
            opacity="0.62"
          />

          {/* Distant lighthouse silhouette & subtle diagonal beacon cone on right bluff */}
          <polygon
            points="324,432 232,374 232,456"
            fill={theme.accentWarm}
            opacity="0.16"
          />
          <path
            d="M 320 492 L 325 438 L 337 438 L 342 492 Z"
            fill={theme.silhouetteMid}
            opacity="0.54"
          />
          <rect
            x="323"
            y="431"
            width="16"
            height="7"
            rx="1.5"
            fill={theme.silhouetteNear}
            opacity="0.54"
          />
          <path
            d="M 322 431 Q 331 421 340 431 Z"
            fill={theme.silhouetteNear}
            opacity="0.54"
          />

          {/* Gentle sea wave bands across the lower expanse */}
          <path
            d="M -10 778 Q 52 758 114 778 T 238 778 T 370 778 L 370 920 L -10 920 Z"
            fill={theme.silhouetteFar}
            opacity="0.54"
          />
          <path
            d="M -10 830 Q 60 812 130 830 T 270 830 T 370 830 L 370 920 L -10 920 Z"
            fill={theme.silhouetteMid}
            opacity="0.4"
          />
          <path
            d="M 24 720 Q 64 708 104 720 T 184 720"
            fill="none"
            stroke={theme.silhouetteNear}
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.34"
          />
          <path
            d="M 210 342 Q 250 330 290 342 T 346 342"
            fill="none"
            stroke={theme.silhouetteNear}
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.32"
          />
        </svg>
      );

    case 4:
    default:
      return (
        <svg
          viewBox="0 0 360 920"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full opacity-[0.44]"
          aria-hidden="true"
        >
          {/* Faint celestial meridian & constellation arcs */}
          <g stroke={theme.lineTint} strokeWidth="0.95" opacity="0.25" fill="none">
            <path d="M 18 170 Q 180 96 342 170" strokeDasharray="3 7" />
            <path d="M 24 218 L 62 184 L 96 206 L 78 248" strokeDasharray="2 5" />
            <path d="M 278 468 L 312 440 L 338 474 L 304 510" strokeDasharray="2 5" />
            <path d="M 32 740 L 70 708 L 104 734" strokeDasharray="2 5" />
          </g>

          {/* Upper alpine ridge silhouette */}
          <path
            d={
              flipped
                ? 'M 0 116 L 68 70 L 138 112 L 222 62 L 298 108 L 360 76 L 360 0 L 0 0 Z'
                : 'M 0 88 L 76 122 L 154 68 L 244 114 L 312 72 L 360 102 L 360 0 L 0 0 Z'
            }
            fill={theme.silhouetteFar}
            opacity="0.54"
          />

          {/* Left flank mountain shoulder & soft cloud wisp */}
          <path
            d="M 0 232 L 72 288 L 48 378 L 0 412 Z"
            fill={theme.silhouetteFar}
            opacity="0.58"
          />
          <ellipse cx="52" cy="316" rx="44" ry="12" fill={theme.accentLight} opacity="0.5" />

          {/* Right flank observatory peak silhouette */}
          <path
            d="M 360 448 L 290 508 L 318 618 L 360 648 Z"
            fill={theme.silhouetteFar}
            opacity="0.58"
          />
          <path
            d="M 304 508 A 22 22 0 0 1 348 508 Z"
            fill={theme.silhouetteMid}
            opacity="0.5"
          />
          <ellipse cx="308" cy="542" rx="40" ry="11" fill={theme.accentLight} opacity="0.48" />

          {/* Lower golden-hour summit ridge bands */}
          <path
            d="M 0 826 L 78 776 L 166 822 L 254 768 L 360 818 L 360 920 L 0 920 Z"
            fill={theme.silhouetteFar}
            opacity="0.58"
          />
          <path
            d="M 0 872 L 94 832 L 188 868 L 284 824 L 360 858 L 360 920 L 0 920 Z"
            fill={theme.silhouetteMid}
            opacity="0.42"
          />
        </svg>
      );
  }
};

/**
 * Layer 3: Editorial storybook ambient vignettes carefully anchored in the 3
 * natural S-curve breathing pockets (top-left, mid-right, bottom-left) so they
 * never collide with tiles, path lines, or mascots. Uses soft territory-tinted
 * outlines and controlled opacity to stay harmoniously recessed.
 */
const MarginVignettes: React.FC<{
  territoryId: 1 | 2 | 3 | 4;
  variant: TerritoryAtmosphereVariant;
  theme: TerritoryAtmosphereTheme;
}> = ({ territoryId, variant, theme }) => {
  const { softInk, accentSoft, accentWarm, accentLight, silhouetteMid, silhouetteNear } =
    theme;

  switch (territoryId) {
    // Território 1: Bosques / Manhã
    case 1:
      return (
        <>
          {/* Pocket A: Top-Left */}
          {variant === 1 || variant === 3 ? (
            <svg
              viewBox="0 0 92 78"
              className="absolute left-1.5 sm:left-4 top-[11%] w-16 sm:w-22 h-auto opacity-[0.64]"
              aria-hidden="true"
            >
              <ellipse cx="46" cy="64" rx="34" ry="7" fill={silhouetteMid} opacity="0.65" />
              <circle cx="24" cy="34" r="14" fill="#639864" stroke={softInk} strokeWidth="1.5" />
              <circle cx="46" cy="25" r="18" fill={accentSoft} stroke={softInk} strokeWidth="1.5" />
              <circle cx="66" cy="37" r="13" fill="#4E8458" stroke={softInk} strokeWidth="1.5" />
              <rect x="42" y="42" width="8" height="20" rx="2.5" fill="#9E734E" stroke={softInk} strokeWidth="1.4" />
              {/* Tiny morning flowers */}
              <circle cx="20" cy="60" r="3" fill={accentWarm} />
              <circle cx="71" cy="59" r="2.6" fill={accentLight} stroke={softInk} strokeWidth="0.9" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 80 72"
              className="absolute left-1.5 sm:left-4 top-[11%] w-15 sm:w-20 h-auto opacity-[0.62]"
              aria-hidden="true"
            >
              {/* Wooden milestone signpost & fern tuft */}
              <ellipse cx="38" cy="59" rx="24" ry="5.5" fill={silhouetteMid} opacity="0.6" />
              <rect x="34" y="16" width="6.5" height="42" rx="2" fill="#9E734E" stroke={softInk} strokeWidth="1.5" />
              <polygon
                points="12,18 52,18 61,25 52,32 12,32"
                fill={accentLight}
                stroke={softInk}
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <line x1="20" y1="25" x2="45" y2="25" stroke={softInk} strokeWidth="1.8" strokeLinecap="round" opacity="0.7" />
              <path d="M 16 58 Q 22 46 31 53" fill="none" stroke={accentSoft} strokeWidth="2.4" strokeLinecap="round" />
              <path d="M 44 57 Q 52 46 60 54" fill="none" stroke={accentSoft} strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          )}

          {/* Pocket B: Mid-Right */}
          {variant === 1 || variant === 2 ? (
            <svg
              viewBox="0 0 68 78"
              className="absolute right-1.5 sm:right-4 top-[47%] w-13 sm:w-16 h-auto opacity-[0.66]"
              aria-hidden="true"
            >
              {/* Hanging morning lantern with soft warm halo */}
              <circle cx="34" cy="39" r="26" fill={accentWarm} opacity="0.22" />
              <path d="M 34 8 L 34 18" stroke={softInk} strokeWidth="1.6" strokeLinecap="round" />
              <path
                d="M 22 21 Q 34 14 46 21 L 43 26 L 25 26 Z"
                fill="#4E8458"
                stroke={softInk}
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <rect x="24" y="26" width="20" height="24" rx="4.5" fill={accentWarm} stroke={softInk} strokeWidth="1.5" />
              <ellipse cx="34" cy="38" rx="5.5" ry="7.5" fill={accentLight} opacity="0.9" />
              <rect x="21" y="50" width="26" height="5" rx="2" fill="#4E8458" stroke={softInk} strokeWidth="1.4" />
              <circle cx="12" cy="31" r="2.2" fill={accentWarm} />
              <circle cx="56" cy="27" r="2.5" fill={accentWarm} />
            </svg>
          ) : (
            <svg
              viewBox="0 0 76 64"
              className="absolute right-1.5 sm:right-4 top-[48%] w-15 sm:w-18 h-auto opacity-[0.62]"
              aria-hidden="true"
            >
              {/* Mossy reading stone & wild mushroom duo */}
              <path
                d="M 10 50 Q 14 28 38 28 Q 62 28 66 50 Z"
                fill={silhouetteNear}
                stroke={softInk}
                strokeWidth="1.5"
              />
              <path d="M 18 40 Q 34 32 52 38" fill="none" stroke={accentSoft} strokeWidth="2.4" strokeLinecap="round" opacity="0.7" />
              <rect x="24" y="42" width="5" height="10" rx="2" fill={accentLight} stroke={softInk} strokeWidth="1.2" />
              <path d="M 17 44 Q 26.5 34 36 44 Z" fill="#D57A5B" stroke={softInk} strokeWidth="1.3" />
              <circle cx="24" cy="40" r="1.3" fill={accentLight} />
              <circle cx="29" cy="41" r="1.1" fill={accentLight} />
            </svg>
          )}

          {/* Pocket C: Bottom-Left */}
          <svg
            viewBox="0 0 78 58"
            className="absolute left-2 sm:left-5 top-[79%] w-14 sm:w-18 h-auto opacity-[0.58]"
            aria-hidden="true"
          >
            {/* Drifting forest foliage & golden firefly pair */}
            <path
              d="M 10 38 C 14 16, 36 12, 48 22 C 39 37, 22 42, 10 38 Z"
              fill={accentSoft}
              stroke={softInk}
              strokeWidth="1.4"
            />
            <path d="M 13 37 Q 29 27 44 23" fill="none" stroke={softInk} strokeWidth="1.3" strokeLinecap="round" opacity="0.7" />
            <path
              d="M 38 45 C 45 32, 60 32, 66 40 C 57 49, 45 49, 38 45 Z"
              fill="#5D9264"
              stroke={softInk}
              strokeWidth="1.4"
            />
            <circle cx="62" cy="18" r="3" fill={accentWarm} opacity="0.85" />
            <circle cx="62" cy="18" r="7" fill={accentWarm} opacity="0.22" />
          </svg>
        </>
      );

    // Território 2: Arquivo / Pergaminhos
    case 2:
      return (
        <>
          {/* Pocket A: Top-Left */}
          {variant === 1 || variant === 3 ? (
            <svg
              viewBox="0 0 84 68"
              className="absolute left-1.5 sm:left-4 top-[11%] w-16 sm:w-20 h-auto opacity-[0.65]"
              aria-hidden="true"
            >
              {/* Stacked archival tomes */}
              <ellipse cx="42" cy="58" rx="30" ry="5.5" fill={silhouetteMid} opacity="0.58" />
              <rect x="10" y="42" width="56" height="12" rx="3" fill={accentSoft} stroke={softInk} strokeWidth="1.5" />
              <line x1="18" y1="48" x2="54" y2="48" stroke={accentLight} strokeWidth="1.6" strokeLinecap="round" />
              <rect x="16" y="29" width="50" height="12" rx="3" fill="#5D846B" stroke={softInk} strokeWidth="1.5" />
              <rect x="12" y="16" width="46" height="12" rx="3" fill={accentWarm} stroke={softInk} strokeWidth="1.5" />
              <path d="M 50 16 L 50 28 L 53 25 L 56 28 L 56 16" fill="#C76A54" opacity="0.85" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 76 70"
              className="absolute left-1.5 sm:left-4 top-[11%] w-15 sm:w-18 h-auto opacity-[0.64]"
              aria-hidden="true"
            >
              {/* Feather quill & inkpot */}
              <path
                d="M 56 10 C 37 17, 30 33, 27 49 C 41 42, 55 28, 56 10 Z"
                fill={accentWarm}
                stroke={softInk}
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <path d="M 52 15 Q 37 30 24 52" fill="none" stroke={softInk} strokeWidth="1.5" strokeLinecap="round" />
              <rect x="14" y="47" width="18" height="14" rx="3.5" fill={softInk} opacity="0.82" />
              <rect x="16" y="42" width="14" height="5.5" rx="1.5" fill={accentSoft} stroke={softInk} strokeWidth="1.3" />
            </svg>
          )}

          {/* Pocket B: Mid-Right */}
          {variant === 1 || variant === 2 ? (
            <svg
              viewBox="0 0 74 72"
              className="absolute right-1.5 sm:right-4 top-[47%] w-14 sm:w-18 h-auto opacity-[0.65]"
              aria-hidden="true"
            >
              {/* Unrolled parchment scroll with muted seal */}
              <rect x="16" y="14" width="40" height="40" rx="4" fill={accentLight} stroke={softInk} strokeWidth="1.5" />
              <rect x="12" y="11" width="48" height="8" rx="4" fill={accentSoft} stroke={softInk} strokeWidth="1.4" />
              <rect x="12" y="49" width="48" height="8" rx="4" fill={accentSoft} stroke={softInk} strokeWidth="1.4" />
              <line x1="24" y1="27" x2="48" y2="27" stroke={softInk} strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />
              <line x1="24" y1="35" x2="41" y2="35" stroke={softInk} strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />
              <circle cx="46" cy="41" r="6" fill="#C75C47" stroke={softInk} strokeWidth="1.3" opacity="0.86" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 70 76"
              className="absolute right-1.5 sm:right-4 top-[47%] w-13 sm:w-16 h-auto opacity-[0.66]"
              aria-hidden="true"
            >
              {/* Warm reading sconce / brass candlestick with soft halo */}
              <circle cx="35" cy="24" r="22" fill={accentWarm} opacity="0.24" />
              <path d="M 35 12 Q 40 20 35 26 Q 30 20 35 12 Z" fill={accentWarm} stroke={softInk} strokeWidth="1.2" />
              <rect x="29" y="27" width="12" height="24" rx="2.5" fill={accentLight} stroke={softInk} strokeWidth="1.4" />
              <rect x="23" y="51" width="24" height="5" rx="2.5" fill={accentSoft} stroke={softInk} strokeWidth="1.4" />
              <path d="M 27 56 L 43 56 L 46 62 L 24 62 Z" fill={accentSoft} stroke={softInk} strokeWidth="1.4" />
            </svg>
          )}

          {/* Pocket C: Bottom-Left */}
          <svg
            viewBox="0 0 74 56"
            className="absolute left-2 sm:left-5 top-[79%] w-14 sm:w-18 h-auto opacity-[0.6]"
            aria-hidden="true"
          >
            {/* Open illuminated folio */}
            <path
              d="M 8 42 L 8 16 Q 22 11 37 18 Q 52 11 66 16 L 66 42 Q 52 37 37 43 Q 22 37 8 42 Z"
              fill={accentLight}
              stroke={softInk}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <line x1="37" y1="18" x2="37" y2="43" stroke={softInk} strokeWidth="1.4" opacity="0.7" />
            <line x1="15" y1="24" x2="30" y2="26" stroke={softInk} strokeWidth="1.3" strokeLinecap="round" opacity="0.4" />
            <line x1="15" y1="31" x2="29" y2="33" stroke={softInk} strokeWidth="1.3" strokeLinecap="round" opacity="0.4" />
            <path d="M 46 16 L 46 30 L 49.5 27 L 53 30 L 53 16" fill={accentWarm} stroke={softInk} strokeWidth="1.2" />
          </svg>
        </>
      );

    // Território 3: Costa / Cartografia
    case 3:
      return (
        <>
          {/* Pocket A: Top-Left */}
          {variant === 1 || variant === 3 ? (
            <svg
              viewBox="0 0 76 76"
              className="absolute left-1.5 sm:left-4 top-[11%] w-15 sm:w-19 h-auto opacity-[0.64]"
              aria-hidden="true"
            >
              {/* Cartographer compass rose */}
              <circle cx="38" cy="38" r="27" fill={accentLight} stroke={softInk} strokeWidth="1.5" />
              <circle cx="38" cy="38" r="20" fill="none" stroke={accentSoft} strokeWidth="1.4" strokeDasharray="3 3" />
              <polygon points="38,13 44,38 38,33 32,38" fill="#5278B8" stroke={softInk} strokeWidth="1.3" strokeLinejoin="round" />
              <polygon points="38,63 44,38 38,43 32,38" fill={accentWarm} stroke={softInk} strokeWidth="1.3" strokeLinejoin="round" />
              <circle cx="38" cy="38" r="3.4" fill={softInk} />
            </svg>
          ) : (
            <svg
              viewBox="0 0 74 62"
              className="absolute left-1.5 sm:left-4 top-[11%] w-15 sm:w-18 h-auto opacity-[0.62]"
              aria-hidden="true"
            >
              {/* Folded coastal chart */}
              <polygon points="10,16 28,11 28,48 10,53" fill={accentLight} stroke={softInk} strokeWidth="1.4" strokeLinejoin="round" />
              <polygon points="28,11 46,16 46,53 28,48" fill="#E8EEF7" stroke={softInk} strokeWidth="1.4" strokeLinejoin="round" />
              <polygon points="46,16 64,11 64,48 46,53" fill={accentLight} stroke={softInk} strokeWidth="1.4" strokeLinejoin="round" />
              <path d="M 16 37 Q 32 25 52 30" fill="none" stroke="#5278B8" strokeWidth="1.6" strokeDasharray="3 3" strokeLinecap="round" />
              <circle cx="54" cy="29" r="3" fill="#C96452" opacity="0.85" />
            </svg>
          )}

          {/* Pocket B: Mid-Right */}
          {variant === 1 || variant === 2 ? (
            <svg
              viewBox="0 0 84 56"
              className="absolute right-1.5 sm:right-4 top-[48%] w-16 sm:w-20 h-auto opacity-[0.64]"
              aria-hidden="true"
            >
              {/* Paper sailboat & coastal swells */}
              <polygon points="22,30 62,30 53,39 31,39" fill={accentLight} stroke={softInk} strokeWidth="1.5" strokeLinejoin="round" />
              <polygon points="32,30 42,11 52,30" fill={accentWarm} stroke={softInk} strokeWidth="1.5" strokeLinejoin="round" />
              <path d="M 8 43 Q 21 37 34 43 T 60 43 T 76 43" fill="none" stroke="#5278B8" strokeWidth="2.4" strokeLinecap="round" opacity="0.72" />
              <path d="M 14 50 Q 27 45 40 50 T 68 50" fill="none" stroke={accentSoft} strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 76 62"
              className="absolute right-1.5 sm:right-4 top-[48%] w-15 sm:w-18 h-auto opacity-[0.6]"
              aria-hidden="true"
            >
              {/* Seabirds & gentle horizon sun */}
              <circle cx="52" cy="26" r="14" fill={accentWarm} opacity="0.32" />
              <circle cx="52" cy="26" r="8" fill={accentWarm} opacity="0.72" />
              <path d="M 14 24 Q 21 17 28 24 Q 35 17 42 24" fill="none" stroke={softInk} strokeWidth="1.6" strokeLinecap="round" />
              <path d="M 26 36 Q 31 31 36 36 Q 41 31 46 36" fill="none" stroke={softInk} strokeWidth="1.4" strokeLinecap="round" opacity="0.75" />
              <path d="M 10 49 Q 24 43 38 49 T 66 49" fill="none" stroke={accentSoft} strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          )}

          {/* Pocket C: Bottom-Left */}
          <svg
            viewBox="0 0 76 52"
            className="absolute left-2 sm:left-5 top-[79%] w-15 sm:w-18 h-auto opacity-[0.58]"
            aria-hidden="true"
          >
            {/* Sea swells & golden beacon star */}
            <path d="M 8 24 Q 22 15 36 24 T 64 24" fill="none" stroke={accentSoft} strokeWidth="2.8" strokeLinecap="round" />
            <path d="M 14 36 Q 28 27 42 36 T 70 36" fill="none" stroke="#5278B8" strokeWidth="2.4" strokeLinecap="round" opacity="0.6" />
            <circle cx="58" cy="14" r="3.2" fill={accentWarm} />
            <circle cx="58" cy="14" r="7.5" fill={accentWarm} opacity="0.22" />
          </svg>
        </>
      );

    // Território 4: Cume / Lareira Estelar
    case 4:
    default:
      return (
        <>
          {/* Pocket A: Top-Left */}
          {variant === 1 || variant === 3 ? (
            <svg
              viewBox="0 0 74 70"
              className="absolute left-1.5 sm:left-4 top-[11%] w-15 sm:w-19 h-auto opacity-[0.66]"
              aria-hidden="true"
            >
              {/* Heraldic summit pennant & guiding star */}
              <line x1="22" y1="12" x2="22" y2="60" stroke={softInk} strokeWidth="2" strokeLinecap="round" />
              <polygon points="22,14 58,23 22,33" fill="#CE614A" stroke={softInk} strokeWidth="1.5" strokeLinejoin="round" />
              <polygon
                points="35,20 37,24 41,24 38,26 39,30 35,28 31,30 32,26 29,24 33,24"
                fill={accentWarm}
              />
              <circle cx="56" cy="49" r="9" fill={accentWarm} opacity="0.22" />
              <polygon
                points="56,42 58,47 63,48 59,51 60,56 56,53 52,56 53,51 49,48 54,47"
                fill={accentWarm}
                stroke={softInk}
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </svg>
          ) : (
            <svg
              viewBox="0 0 72 66"
              className="absolute left-1.5 sm:left-4 top-[11%] w-14 sm:w-18 h-auto opacity-[0.64]"
              aria-hidden="true"
            >
              {/* Crescent moon & golden star cluster */}
              <circle cx="28" cy="30" r="18" fill={accentWarm} opacity="0.2" />
              <path
                d="M 32 14 A 15 15 0 1 0 42 42 A 12 12 0 1 1 32 14 Z"
                fill={accentWarm}
                stroke={softInk}
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <polygon
                points="52,18 54,23 59,24 55,27 56,32 52,29 48,32 49,27 45,24 50,23"
                fill={accentWarm}
                stroke={softInk}
                strokeWidth="1.1"
              />
              <circle cx="54" cy="46" r="2.8" fill={accentSoft} />
            </svg>
          )}

          {/* Pocket B: Mid-Right */}
          {variant === 1 || variant === 2 ? (
            <svg
              viewBox="0 0 86 78"
              className="absolute right-1.5 sm:right-4 top-[47%] w-16 sm:w-20 h-auto opacity-[0.65]"
              aria-hidden="true"
            >
              {/* Starry hearth pavilion */}
              <circle cx="43" cy="34" r="28" fill={accentWarm} opacity="0.18" />
              <rect x="16" y="40" width="54" height="28" rx="4" fill={accentLight} stroke={softInk} strokeWidth="1.5" />
              <path d="M 20 40 A 23 23 0 0 1 66 40 Z" fill="#CE614A" stroke={softInk} strokeWidth="1.5" />
              <polygon points="43,7 39,17 47,17" fill={accentWarm} stroke={softInk} strokeWidth="1.3" />
              <rect x="36" y="51" width="14" height="17" rx="7" fill={softInk} opacity="0.78" />
              <circle cx="14" cy="21" r="2.6" fill={accentWarm} />
              <circle cx="72" cy="17" r="2.4" fill={accentWarm} />
            </svg>
          ) : (
            <svg
              viewBox="0 0 74 70"
              className="absolute right-1.5 sm:right-4 top-[47%] w-14 sm:w-18 h-auto opacity-[0.64]"
              aria-hidden="true"
            >
              {/* Brass summit astrolabe / medallion */}
              <circle cx="37" cy="35" r="24" fill={accentWarm} opacity="0.22" />
              <circle cx="37" cy="35" r="19" fill={accentLight} stroke={softInk} strokeWidth="1.5" />
              <circle cx="37" cy="35" r="13" fill="none" stroke={accentSoft} strokeWidth="1.4" strokeDasharray="3 3" />
              <ellipse cx="37" cy="35" rx="18" ry="7" transform="rotate(-24 37 35)" fill="none" stroke={softInk} strokeWidth="1.2" opacity="0.7" />
              <circle cx="37" cy="35" r="3.5" fill={accentWarm} stroke={softInk} strokeWidth="1.2" />
            </svg>
          )}

          {/* Pocket C: Bottom-Left */}
          <svg
            viewBox="0 0 68 62"
            className="absolute left-2 sm:left-5 top-[79%] w-13 sm:w-17 h-auto opacity-[0.62]"
            aria-hidden="true"
          >
            {/* Glowing star medallion & open chronicle */}
            <circle cx="34" cy="31" r="22" fill={accentWarm} opacity="0.26" />
            <circle cx="34" cy="31" r="17" fill={accentWarm} stroke={softInk} strokeWidth="1.4" opacity="0.82" />
            <path
              d="M 22 37 L 22 25 Q 34 20 34 27 Q 34 20 46 25 L 46 37 Q 34 33 34 38 Q 34 33 22 37 Z"
              fill={accentLight}
              stroke={softInk}
              strokeWidth="1.4"
            />
          </svg>
        </>
      );
  }
};

interface GlintSpec {
  left: string;
  top: string;
  size: number;
  delay: string;
  warm: boolean;
}

const GLINT_SPECS_BY_VARIANT: Record<TerritoryAtmosphereVariant, GlintSpec[]> = {
  1: [
    { left: '12%', top: '7%', size: 6, delay: '0s', warm: true },
    { left: '22%', top: '26%', size: 4, delay: '1.4s', warm: false },
    { left: '88%', top: '34%', size: 5, delay: '0.8s', warm: true },
    { left: '84%', top: '62%', size: 6, delay: '2.1s', warm: true },
    { left: '15%', top: '71%', size: 4, delay: '0.4s', warm: false },
    { left: '86%', top: '89%', size: 5, delay: '1.8s', warm: true },
  ],
  2: [
    { left: '16%', top: '8%', size: 5, delay: '0.6s', warm: true },
    { left: '85%', top: '22%', size: 6, delay: '1.9s', warm: true },
    { left: '11%', top: '36%', size: 4, delay: '1.1s', warm: false },
    { left: '89%', top: '58%', size: 5, delay: '0.2s', warm: true },
    { left: '18%', top: '84%', size: 6, delay: '2.4s', warm: true },
    { left: '82%', top: '91%', size: 4, delay: '1.3s', warm: false },
  ],
  3: [
    { left: '14%', top: '9%', size: 5, delay: '0.3s', warm: true },
    { left: '24%', top: '28%', size: 4, delay: '1.7s', warm: false },
    { left: '87%', top: '38%', size: 6, delay: '0.9s', warm: true },
    { left: '83%', top: '64%', size: 4, delay: '2.2s', warm: false },
    { left: '14%', top: '75%', size: 5, delay: '1.2s', warm: true },
    { left: '88%', top: '88%', size: 5, delay: '0.5s', warm: true },
  ],
  4: [
    { left: '15%', top: '6%', size: 6, delay: '0.4s', warm: true },
    { left: '86%', top: '25%', size: 5, delay: '1.5s', warm: true },
    { left: '13%', top: '35%', size: 5, delay: '2.0s', warm: false },
    { left: '88%', top: '57%', size: 6, delay: '0.7s', warm: true },
    { left: '17%', top: '82%', size: 4, delay: '1.1s', warm: false },
    { left: '84%', top: '90%', size: 5, delay: '2.5s', warm: true },
  ],
};

/**
 * Multi-layered atmospheric backdrop for each 10-tile board segment.
 * Combines 4 recessed planes:
 * 1. ambient-wash: territory light gradients & subtle warm light pools
 * 2. distant-silhouettes: low-contrast terrain/architecture silhouettes
 * 3. margin-vignettes: storybook props placed in the S-curve breathing zones
 * 4. warm-glints + soft center corridor integration veil so foreground tiles,
 *    path lines, and mascots remain effortlessly crisp and legible.
 */
export const TerritoryAtmosphereBackdrop: React.FC<
  TerritoryAtmosphereBackdropProps
> = ({ territoryId, segmentIndexInTerritory, isCurrentSegment = false }) => {
  const [isDark, setIsDark] = React.useState<boolean>(() => isDarkAtmosphereActive());
  React.useEffect(() => {
    setIsDark(isDarkAtmosphereActive());
    if (typeof document === 'undefined' || !document.documentElement || typeof MutationObserver === 'undefined') {
      return;
    }
    const observer = new MutationObserver(() => {
      setIsDark(isDarkAtmosphereActive());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  const normalizedTerritoryId = normalizeTerritoryAtmosphereId(territoryId);
  const variant = normalizeAtmosphereVariant(segmentIndexInTerritory);
  const theme = isDark
    ? TERRITORY_ATMOSPHERE_DARK_THEMES[normalizedTerritoryId]
    : TERRITORY_ATMOSPHERE_THEMES[normalizedTerritoryId];
  const glints = GLINT_SPECS_BY_VARIANT[variant];

  return (
    <div
      data-testid="territory-atmosphere-backdrop"
      data-territory-id={normalizedTerritoryId}
      data-segment-variant={variant}
      data-current-segment={isCurrentSegment ? 'true' : 'false'}
      className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
      aria-hidden="true"
    >
      {/* Layer 1: Atmospheric Light & Depth Wash */}
      <div
        data-atmosphere-layer="ambient-wash"
        className="absolute inset-0"
        style={{
          backgroundImage: [
            `radial-gradient(ellipse 68% 36% at 14% 16%, ${theme.warmGlow} 0%, transparent 72%)`,
            `radial-gradient(ellipse 64% 34% at 88% 52%, ${theme.washPrimary} 0%, transparent 74%)`,
            `radial-gradient(ellipse 72% 38% at 22% 86%, ${theme.washSecondary} 0%, transparent 72%)`,
            `linear-gradient(180deg, ${theme.washSecondary} 0%, transparent 18%, transparent 82%, ${theme.washPrimary} 100%)`,
          ].join(', '),
        }}
      />

      {/* Layer 2: Soft Distant Terrain & Architecture Silhouettes */}
      <div data-atmosphere-layer="distant-silhouettes" className="absolute inset-0">
        <DistantTerritorySilhouettes
          territoryId={normalizedTerritoryId}
          variant={variant}
          theme={theme}
        />
      </div>

      {/* Layer 3: Margin Storybook Vignettes in S-Curve Breathing Zones */}
      <div data-atmosphere-layer="margin-vignettes" className="absolute inset-0">
        <MarginVignettes
          territoryId={normalizedTerritoryId}
          variant={variant}
          theme={theme}
        />
      </div>

      {/* Layer 4: Discreet Warm Ambient Glints & Center-Corridor Integration Veil */}
      <div data-atmosphere-layer="warm-glints" className="absolute inset-0">
        {glints.map((glint, idx) => (
          <span
            key={idx}
            className="absolute rounded-full animate-atmosphere-glint"
            style={{
              left: glint.left,
              top: glint.top,
              width: `${glint.size}px`,
              height: `${glint.size}px`,
              backgroundColor: glint.warm ? theme.accentWarm : theme.accentLight,
              boxShadow: glint.warm
                ? `0 0 ${glint.size * 2.4}px ${Math.max(2, glint.size * 0.6)}px ${theme.warmGlow}`
                : `0 0 ${glint.size * 1.8}px 1px rgba(250, 245, 232, 0.55)`,
              animationDelay: glint.delay,
            }}
          />
        ))}

        {/* Continuous bottom blend covers trailing chest area without a flat horizontal seam */}
        <div
          className="absolute inset-x-0 bottom-0 h-36"
          style={{
            backgroundImage: `linear-gradient(180deg, transparent 0%, ${theme.surfaceRgba} 100%)`,
          }}
        />
        {/* Soft center-corridor veil keeps trail tiles, numbers & mascots effortlessly legible */}
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `linear-gradient(90deg, transparent 0%, ${theme.surfaceRgba} 30%, ${theme.surfaceRgba} 70%, transparent 100%)`,
          }}
        />
      </div>
    </div>
  );
};
