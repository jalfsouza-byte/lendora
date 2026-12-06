import React from 'react';
import type { CoinCosmeticId, MascotAccessoryCosmeticId } from '@/src/types/coins';
import type { PawnId } from '@/src/types/game';
import type { UserPlanTier } from '@/src/types/plan';
import { isPremiumPawnId } from '@/src/config/gameConfig';
import { getCosmeticDefinition } from '@/src/engine/coinEconomy';

/**
 * Editorial brass/gold medallion coin icon (pure inline SVG, zero external assets).
 */
export const CoinIcon: React.FC<{ className?: string }> = ({
  className = 'w-4 h-4',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 ${className}`}
  >
    <circle
      cx="12"
      cy="12"
      r="10"
      fill="#F5CE52"
      stroke="#231B15"
      strokeWidth="2"
    />
    <circle
      cx="12"
      cy="12"
      r="7.2"
      fill="none"
      stroke="#9A6305"
      strokeWidth="1.2"
      strokeDasharray="2 1.5"
    />
    <path
      d="M8.5 9.2c1.2-.5 2.4-.5 3.5.3 1.1-.8 2.3-.8 3.5-.3v6c-1.2-.5-2.4-.4-3.5.4-1.1-.8-2.3-.9-3.5-.4v-6Z"
      fill="#FAF5E8"
      stroke="#231B15"
      strokeWidth="1.35"
      strokeLinejoin="round"
    />
    <path d="M12 9.5v6" stroke="#231B15" strokeWidth="1.2" />
  </svg>
);

export interface MascotBustAccessoryCalibration {
  /** Vertical offset in viewBox (0..100) units to sit cleanly below each mascot's chin */
  offsetY: number;
  /** Subtle uniform scale around (50, 64) to match shoulder/chest proportion */
  scale: number;
}

/**
 * Calibrated neck/bust placement per mascot (in 100×100 square bust space).
 * Keeps every tie, necklace, scarf, and light vest strictly on the neck/chest
 * area without ever covering eyes, glasses, beaks, snouts, whiskers, or smiles.
 */
export function getAccessoryBustCalibration(
  pawnId: PawnId
): MascotBustAccessoryCalibration {
  switch (pawnId) {
    case 'fox':
      return { offsetY: 6.8, scale: 0.88 };
    case 'cat':
      return { offsetY: 3.2, scale: 0.96 };
    case 'wolf':
      return { offsetY: 1.5, scale: 0.96 };
    case 'turtle':
      return { offsetY: 1.5, scale: 0.96 };
    case 'frog':
      return { offsetY: 0.8, scale: 1 };
    case 'owl':
    default:
      return { offsetY: 0.5, scale: 1 };
  }
}

function isMascotAccessoryId(
  id: CoinCosmeticId | string | null | undefined
): id is MascotAccessoryCosmeticId {
  if (!id) return false;
  const def = getCosmeticDefinition(id);
  return Boolean(def && def.kind === 'accessory');
}

/**
 * Crisp standalone editorial inline SVG icon representing a mascot bust accessory
 * (used in Profile badges and compact labels).
 */
export const MascotAccessoryGlyph: React.FC<{
  accessoryId: CoinCosmeticId;
  className?: string;
}> = ({ accessoryId, className = 'w-5 h-5' }) => {
  if (accessoryId === 'acc_bowtie_emerald') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <path
          d="M5 10.5 14 15v2L5 21.5c-1.1.5-2-.3-2-1.5v-8c0-1.2.9-2 2-1.5Z"
          fill="#145338"
          stroke="#231B15"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M27 10.5 18 15v2l9 4.5c1.1.5 2-.3 2-1.5v-8c0-1.2-.9-2-2-1.5Z"
          fill="#145338"
          stroke="#231B15"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <rect
          x="13"
          y="12.5"
          width="6"
          height="7"
          rx="2"
          fill="#F5CE52"
          stroke="#231B15"
          strokeWidth="1.9"
        />
      </svg>
    );
  }

  if (accessoryId === 'acc_necktie_crimson') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <polygon
          points="12,5 20,5 18.5,11 13.5,11"
          fill="#B83220"
          stroke="#231B15"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <polygon
          points="13.5,11 18.5,11 21,23 16,28 11,23"
          fill="#B83220"
          stroke="#231B15"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <line x1="12.6" y1="16" x2="19.4" y2="14" stroke="#F5CE52" strokeWidth="2" />
        <line x1="11.8" y1="21.5" x2="20.2" y2="19.5" stroke="#F5CE52" strokeWidth="2" />
      </svg>
    );
  }

  if (accessoryId === 'acc_necklace_medallion') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <path
          d="M6 9c3 6.5 7 9.5 10 9.5s7-3 10-9.5"
          fill="none"
          stroke="#231B15"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M6 9c3 6.5 7 9.5 10 9.5s7-3 10-9.5"
          fill="none"
          stroke="#F5CE52"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle
          cx="16"
          cy="21"
          r="6.2"
          fill="#F5CE52"
          stroke="#231B15"
          strokeWidth="2"
        />
        <path
          d="M13.2 19.3c1-.4 1.9-.3 2.8.3.9-.6 1.8-.7 2.8-.3v3.5c-1-.3-1.9-.2-2.8.4-.9-.6-1.8-.7-2.8-.4v-3.5Z"
          fill="#FAF5E8"
          stroke="#231B15"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (accessoryId === 'acc_necklace_pearls') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <circle cx="6.5" cy="12" r="2.7" fill="#FAF5E8" stroke="#231B15" strokeWidth="1.6" />
        <circle cx="9.8" cy="16.4" r="2.8" fill="#FAF5E8" stroke="#231B15" strokeWidth="1.6" />
        <circle cx="22.2" cy="16.4" r="2.8" fill="#FAF5E8" stroke="#231B15" strokeWidth="1.6" />
        <circle cx="25.5" cy="12" r="2.7" fill="#FAF5E8" stroke="#231B15" strokeWidth="1.6" />
        <circle cx="16" cy="19.2" r="3.8" fill="#F5CE52" stroke="#231B15" strokeWidth="1.8" />
      </svg>
    );
  }

  if (accessoryId === 'acc_scarf_guild') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <path
          d="M18 15h6.5v10.5l-3.2-1.4-3.3 1.4V15Z"
          fill="#145338"
          stroke="#231B15"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <rect x="19" y="19.5" width="4.5" height="2.2" fill="#F5CE52" />
        <rect
          x="4.5"
          y="9.5"
          width="23"
          height="8"
          rx="4"
          fill="#145338"
          stroke="#231B15"
          strokeWidth="2"
        />
        <rect x="10.5" y="10.5" width="3" height="6" fill="#F5CE52" />
        <rect x="18.5" y="10.5" width="3" height="6" fill="#F5CE52" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path
        d="M5 10.5 11.5 7l4.5 9.5L20.5 7 27 10.5v15H17.5l-1.5-5.5-1.5 5.5H5v-15Z"
        fill="#9A6305"
        stroke="#231B15"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M11.5 7 15 16.5H12.2L9.2 9.2Z"
        fill="#FAF5E8"
        stroke="#231B15"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M20.5 7 17 16.5h2.8l3-7.3Z"
        fill="#FAF5E8"
        stroke="#231B15"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="11.5" cy="21" r="1.6" fill="#F5CE52" stroke="#231B15" strokeWidth="1" />
      <circle cx="20.5" cy="21" r="1.6" fill="#F5CE52" stroke="#231B15" strokeWidth="1" />
    </svg>
  );
};

/**
 * Lightweight inline SVG bust accessory worn directly on the mascot's neck/chest.
 * Calibrated per mascot to sit strictly below the chin without obscuring faces
 * or altering the original mascot artwork. Purely visual (zero gameplay bonus).
 */
export const MascotBustAccessoryOverlay: React.FC<{
  pawnId: PawnId;
  accessoryId: CoinCosmeticId | null | undefined;
  compact?: boolean;
}> = ({ pawnId, accessoryId, compact = false }) => {
  if (!isMascotAccessoryId(accessoryId)) return null;
  const { offsetY, scale } = getAccessoryBustCalibration(pawnId);
  const strokeW = compact ? 2.8 : 2.3;

  const renderBustPiece = () => {
    switch (accessoryId) {
      case 'acc_bowtie_emerald':
        return (
          <g>
            {/* Left wing */}
            <path
              d="M34 59.5 47.5 64.2v3.6L34 72.5c-1.8.6-3.2-.7-3.2-2.6v-7.8c0-1.9 1.4-3.2 3.2-2.6Z"
              fill="#145338"
              stroke="#231B15"
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            {/* Right wing */}
            <path
              d="M66 59.5 52.5 64.2v3.6L66 72.5c1.8.6 3.2-.7 3.2-2.6v-7.8c0-1.9-1.4-3.2-3.2-2.6Z"
              fill="#145338"
              stroke="#231B15"
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            {/* Subtle highlight pleats */}
            <path
              d="M36.5 66h6.5M57 66h6.5"
              stroke="#238259"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            {/* Center gold knot */}
            <rect
              x="46"
              y="62"
              width="8"
              height="8"
              rx="2.6"
              fill="#F5CE52"
              stroke="#231B15"
              strokeWidth={strokeW}
            />
          </g>
        );

      case 'acc_necktie_crimson':
        return (
          <g>
            {/* Tie blade */}
            <polygon
              points="46.2,65.5 53.8,65.5 56.4,78.5 50,84 43.6,78.5"
              fill="#B83220"
              stroke="#231B15"
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            {/* Editorial golden diagonal stripes */}
            <line
              x1="45.6"
              y1="71.2"
              x2="54.6"
              y2="68.8"
              stroke="#F5CE52"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <line
              x1="44.8"
              y1="77.2"
              x2="55.3"
              y2="74.6"
              stroke="#F5CE52"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Top collar knot */}
            <polygon
              points="44.8,60 55.2,60 53.6,66.2 46.4,66.2"
              fill="#D63B27"
              stroke="#231B15"
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
          </g>
        );

      case 'acc_necklace_medallion':
        return (
          <g>
            {/* Curved brass chain across collar */}
            <path
              d="M31.5 60.5Q50 72.5 68.5 60.5"
              fill="none"
              stroke="#231B15"
              strokeWidth={strokeW + 1.5}
              strokeLinecap="round"
            />
            <path
              d="M31.5 60.5Q50 72.5 68.5 60.5"
              fill="none"
              stroke="#F5CE52"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
            {/* Open-book brass pendant */}
            <circle
              cx="50"
              cy="71.5"
              r="6.8"
              fill="#F5CE52"
              stroke="#231B15"
              strokeWidth={strokeW}
            />
            <path
              d="M46.8 69.5c1.1-.4 2.2-.3 3.2.4 1-.7 2.1-.8 3.2-.4v4c-1.1-.3-2.2-.2-3.2.4-1-.6-2.1-.7-3.2-.4v-4Z"
              fill="#FAF5E8"
              stroke="#231B15"
              strokeWidth="1.25"
              strokeLinejoin="round"
            />
          </g>
        );

      case 'acc_necklace_pearls':
        return (
          <g>
            <path
              d="M31 61Q50 72 69 61"
              fill="none"
              stroke="#231B15"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            {[
              [33.5, 62.6],
              [38.5, 65.8],
              [44, 68],
              [56, 68],
              [61.5, 65.8],
              [66.5, 62.6],
            ].map(([cx, cy], idx) => (
              <circle
                key={idx}
                cx={cx}
                cy={cy}
                r="3.2"
                fill="#FAF5E8"
                stroke="#231B15"
                strokeWidth={compact ? 2.1 : 1.75}
              />
            ))}
            {/* Golden center clasp */}
            <circle
              cx="50"
              cy="69.2"
              r="4.3"
              fill="#F5CE52"
              stroke="#231B15"
              strokeWidth={strokeW}
            />
          </g>
        );

      case 'acc_scarf_guild':
        return (
          <g>
            {/* Tucked scarf tail resting gently on right chest */}
            <path
              d="M54.5 66.5h9.5v13.2l-4.7-2.2-4.8 2.2V66.5Z"
              fill="#145338"
              stroke="#231B15"
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            <rect x="55.8" y="72.4" width="6.9" height="2.6" fill="#F5CE52" />
            {/* Curved collar wrap sitting cleanly below chin */}
            <path
              d="M28.5 61.2C36 65.4 64 65.4 71.5 61.2C73.5 64 72.8 68.4 69.8 69.8C61.5 73.2 38.5 73.2 30.2 69.8C27.2 68.4 26.5 64 28.5 61.2Z"
              fill="#145338"
              stroke="#231B15"
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            {/* Golden woven guild stripes */}
            <path
              d="M39.5 64.5v6.4M44.5 65.1v6.5M58 64.8v6.4"
              stroke="#F5CE52"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          </g>
        );

      case 'acc_vest_chronicle':
      default:
        return (
          <g>
            {/* Left vest panel */}
            <path
              d="M27.5 66.5C32.5 63.5 38.5 62.5 42.5 64.2L47.5 81.2C39.2 81.6 31.8 80.5 24.8 78.2C25.2 73.8 26.2 69.8 27.5 66.5Z"
              fill="#9A6305"
              stroke="#231B15"
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            {/* Right vest panel */}
            <path
              d="M72.5 66.5C67.5 63.5 61.5 62.5 57.5 64.2L52.5 81.2C60.8 81.6 68.2 80.5 75.2 78.2C74.8 73.8 73.8 69.8 72.5 66.5Z"
              fill="#9A6305"
              stroke="#231B15"
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            {/* Cream editorial lapels */}
            <path
              d="M42.5 64.2 46.8 77.6 42.6 76.8 39 65.5Z"
              fill="#FAF5E8"
              stroke="#231B15"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path
              d="M57.5 64.2 53.2 77.6 57.4 76.8 61 65.5Z"
              fill="#FAF5E8"
              stroke="#231B15"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            {/* Tiny brass buttons */}
            <circle cx="36.5" cy="75.8" r="2.2" fill="#F5CE52" stroke="#231B15" strokeWidth="1.4" />
            <circle cx="63.5" cy="75.8" r="2.2" fill="#F5CE52" stroke="#231B15" strokeWidth="1.4" />
          </g>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      data-testid="mascot-bust-accessory-overlay"
      data-accessory-id={accessoryId}
      className="pointer-events-none absolute inset-0 w-full h-full z-10 overflow-visible"
    >
      <g
        transform={`translate(50 ${64 + offsetY}) scale(${scale}) translate(-50 -64)`}
      >
        {renderBustPiece()}
      </g>
    </svg>
  );
};

export interface PawnFramePedestalStyle {
  frameId: CoinCosmeticId;
  label: string;
  topFill: string;
  innerPlateFill: string;
  sideFill: string;
  innerStroke: string;
  outerStroke: string;
  accentFill: string;
  hasRivets: boolean;
  hasDiamondEmblem: boolean;
}

/**
 * Pure visual lookup mapping an equipped editorial frame to a low-profile
 * tabletop standee pedestal beneath the player's pawn on the 160-tile trail.
 * Strictly cosmetic — never grants steps or points.
 */
export function getPawnFramePedestalStyle(
  frameId: CoinCosmeticId | string | null | undefined
): PawnFramePedestalStyle | null {
  if (!frameId) return null;
  const def = getCosmeticDefinition(frameId);
  if (!def || def.kind !== 'frame') return null;

  if (frameId === 'frame_emerald_folio') {
    return {
      frameId: 'frame_emerald_folio',
      label: def.name,
      topFill: '#145338',
      innerPlateFill: '#1D6A49',
      sideFill: '#0D3826',
      innerStroke: '#F5CE52',
      outerStroke: '#231B15',
      accentFill: '#F5CE52',
      hasRivets: false,
      hasDiamondEmblem: false,
    };
  }

  if (frameId === 'frame_royal_edition') {
    return {
      frameId: 'frame_royal_edition',
      label: def.name,
      topFill: '#F5CE52',
      innerPlateFill: '#FAF5E8',
      sideFill: '#9A6305',
      innerStroke: '#9A6305',
      outerStroke: '#231B15',
      accentFill: '#FAF5E8',
      hasRivets: true,
      hasDiamondEmblem: true,
    };
  }

  return {
    frameId: 'frame_brass_ledger',
    label: def.name,
    topFill: '#F2EBD9',
    innerPlateFill: '#FAF5E8',
    sideFill: '#B47608',
    innerStroke: '#B47608',
    outerStroke: '#231B15',
    accentFill: '#F5CE52',
    hasRivets: true,
    hasDiamondEmblem: false,
  };
}

export interface TrailPawnCosmeticsResolution {
  frameId: CoinCosmeticId | null;
  accessoryId: CoinCosmeticId | null;
  /** Strictly cosmetic invariant: frames and accessories NEVER add board steps */
  extraStepsBonus: 0;
  /** Strictly cosmetic invariant: frames and accessories NEVER add score/points */
  extraPointsBonus: 0;
}

/**
 * Resolves the optional equipped frame pedestal and at most 1 equipped bust
 * accessory for a board pawn on the 160-tile trail. Purely visual, zero bonus.
 */
export function resolveTrailPawnCosmetics(params: {
  isCurrentUser: boolean;
  equippedFrameId?: CoinCosmeticId | string | null;
  equippedAccessoryId?: CoinCosmeticId | string | null;
  contextFrameId?: CoinCosmeticId | null;
  contextAccessoryId?: CoinCosmeticId | null;
}): TrailPawnCosmeticsResolution {
  const rawFrame =
    params.equippedFrameId !== undefined
      ? params.equippedFrameId
      : params.isCurrentUser
      ? params.contextFrameId ?? null
      : null;

  const rawAccessory =
    params.equippedAccessoryId !== undefined
      ? params.equippedAccessoryId
      : params.isCurrentUser
      ? params.contextAccessoryId ?? null
      : null;

  const frameDef = rawFrame ? getCosmeticDefinition(rawFrame) : null;
  const accessoryDef = rawAccessory ? getCosmeticDefinition(rawAccessory) : null;

  return {
    frameId: frameDef && frameDef.kind === 'frame' ? frameDef.id : null,
    accessoryId:
      accessoryDef && accessoryDef.kind === 'accessory'
        ? accessoryDef.id
        : null,
    extraStepsBonus: 0,
    extraPointsBonus: 0,
  };
}

export interface AccessoryPreviewMascotResolution {
  previewPawnId: PawnId;
  isDifferentFromActivePawn: boolean;
  isPremiumPreviewLocked: boolean;
  /** Strictly visual preview: never mutates the player's saved active mascot */
  mutatesActivePawn: false;
  /** Strictly cosmetic invariant: previewing or equipping accessories grants zero bonus steps */
  extraStepsBonus: 0;
  /** Strictly cosmetic invariant: previewing or equipping accessories grants zero bonus points */
  extraPointsBonus: 0;
}

/**
 * Resolves which mascot is displayed in the Coin Shop Accessories preview
 * without mutating the player's active profile pawn or affecting gameplay rules.
 */
export function resolveAccessoryPreviewMascot(params: {
  activePawnId: PawnId;
  selectedPreviewPawnId?: PawnId | null;
  planTier: UserPlanTier;
}): AccessoryPreviewMascotResolution {
  const previewPawnId = params.selectedPreviewPawnId ?? params.activePawnId;
  return {
    previewPawnId,
    isDifferentFromActivePawn: previewPawnId !== params.activePawnId,
    isPremiumPreviewLocked:
      isPremiumPawnId(previewPawnId) && params.planTier !== 'premium',
    mutatesActivePawn: false,
    extraStepsBonus: 0,
    extraPointsBonus: 0,
  };
}

/**
 * Low-profile tactile tabletop standee pedestal rendered strictly beneath the
 * mascot silhouette on the 160-tile trail when a frame is equipped.
 * Never overlays the mascot artwork or obscures tile readability.
 */
export const PawnFramePedestal: React.FC<{
  frameId: CoinCosmeticId | null | undefined;
  size?: 'xs' | 'sm' | 'md';
  isMoving?: boolean;
  className?: string;
}> = ({ frameId, size = 'md', isMoving = false, className = '-mt-1' }) => {
  const style = getPawnFramePedestalStyle(frameId);
  if (!style) return null;

  const dims =
    size === 'xs'
      ? 'w-[46px] h-[16px]'
      : size === 'sm'
      ? 'w-[54px] h-[18px]'
      : 'w-[64px] h-[22px]';

  return (
    <span
      data-testid="board-pawn-frame-pedestal"
      data-frame-id={style.frameId}
      data-pedestal-size={size}
      title={`Base da moldura: ${style.label}`}
      aria-hidden="true"
      className={`relative z-[15] inline-flex items-center justify-center shrink-0 pointer-events-none transition-transform duration-150 ${className} ${
        isMoving ? 'scale-95 opacity-90' : 'scale-100 opacity-100'
      }`}
    >
      <svg
        viewBox="0 0 72 24"
        fill="none"
        className={`${dims} drop-shadow-[0_2px_1.5px_rgba(35,27,21,0.42)]`}
      >
        {/* Soft tabletop contact shadow */}
        <ellipse cx="36" cy="19.6" rx="32.5" ry="3.8" fill="#231B15" opacity="0.26" />
        {/* Lower bevel skirt of the tabletop plinth */}
        <path
          d="M5 10.6C5 15.5 18.9 19.6 36 19.6C53.1 19.6 67 15.5 67 10.6V14.2C67 19.1 53.1 22.8 36 22.8C18.9 22.8 5 19.1 5 14.2V10.6Z"
          fill={style.sideFill}
          stroke={style.outerStroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Upper editorial surface plate */}
        <ellipse
          cx="36"
          cy="10.4"
          rx="31"
          ry="8.2"
          fill={style.topFill}
          stroke={style.outerStroke}
          strokeWidth="1.8"
        />
        {/* Inner inlay hairline */}
        <ellipse
          cx="36"
          cy="10.2"
          rx="25"
          ry="5.3"
          fill={style.innerPlateFill}
          stroke={style.innerStroke}
          strokeWidth="1.35"
        />
        {/* Subtle side rivets for brass / royal collector editions */}
        {style.hasRivets && (
          <>
            <circle
              cx="12.5"
              cy="10.4"
              r="1.55"
              fill={style.accentFill}
              stroke={style.outerStroke}
              strokeWidth="0.95"
            />
            <circle
              cx="59.5"
              cy="10.4"
              r="1.55"
              fill={style.accentFill}
              stroke={style.outerStroke}
              strokeWidth="0.95"
            />
          </>
        )}
        {/* Centered front editorial diamond stud on Royal Collector Edition */}
        {style.hasDiamondEmblem && (
          <polygon
            points="36,15.3 39.4,18.4 36,21.5 32.6,18.4"
            fill={style.accentFill}
            stroke={style.outerStroke}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </span>
  );
};

/**
 * Pure SVG/CSS editorial badge naming the mascot's equipped bust accessory
 * beside the reader's profile identity.
 */
export const CollectorAccessoryBadge: React.FC<{
  accessoryId: CoinCosmeticId | null | undefined;
  size?: 'sm' | 'md';
  showLabel?: boolean;
}> = ({ accessoryId, size = 'sm', showLabel = true }) => {
  const def = getCosmeticDefinition(accessoryId);
  if (!def || def.kind !== 'accessory') return null;

  const iconSize = size === 'md' ? 'w-6 h-6' : 'w-4 h-4';

  return (
    <span
      data-testid={`collector-accessory-${accessoryId}`}
      title={def.name}
      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#231B15]"
    >
      <MascotAccessoryGlyph accessoryId={def.id} className={iconSize} />
      {showLabel && <span className="truncate">{def.name}</span>}
    </span>
  );
};

/**
 * Pure CSS/SVG editorial frame applied around a profile/identity card container.
 * Keeps character mascot artwork completely clear of overlays.
 */
export const CollectorFrameWrapper: React.FC<{
  frameId: CoinCosmeticId | null | undefined;
  className?: string;
  children: React.ReactNode;
}> = ({ frameId, className = '', children }) => {
  const def = getCosmeticDefinition(frameId);
  if (!def || def.kind !== 'frame') {
    return <div className={className}>{children}</div>;
  }

  const frameClass =
    frameId === 'frame_brass_ledger'
      ? 'ring-2 ring-[#B47608] ring-offset-2 ring-offset-[#FAF5E8] border-[#231B15]'
      : frameId === 'frame_emerald_folio'
      ? 'ring-2 ring-[#145338] ring-offset-2 ring-offset-[#FAF5E8] border-[#145338]'
      : 'ring-2 ring-[#F5CE52] ring-offset-2 ring-offset-[#231B15] border-[#231B15]';

  const cornerStroke =
    frameId === 'frame_emerald_folio'
      ? '#145338'
      : frameId === 'frame_royal_edition'
      ? '#B47608'
      : '#9A6305';

  return (
    <div
      data-testid={`collector-frame-${frameId}`}
      className={`relative rounded-2xl ${frameClass} ${className}`}
    >
      {/* Subtle editorial SVG corner rules (pointer-events-none, strictly outside inner content) */}
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="pointer-events-none absolute top-2 left-2 w-4 h-4 opacity-80"
      >
        <path
          d="M2 14V4a2 2 0 0 1 2-2h10"
          fill="none"
          stroke={cornerStroke}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {frameId === 'frame_royal_edition' && (
          <circle cx="6.5" cy="6.5" r="1.8" fill="#F5CE52" stroke="#231B15" strokeWidth="0.9" />
        )}
      </svg>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="pointer-events-none absolute top-2 right-2 w-4 h-4 opacity-80"
      >
        <path
          d="M10 2h10a2 2 0 0 1 2 2v10"
          fill="none"
          stroke={cornerStroke}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {frameId === 'frame_royal_edition' && (
          <circle cx="17.5" cy="6.5" r="1.8" fill="#F5CE52" stroke="#231B15" strokeWidth="0.9" />
        )}
      </svg>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="pointer-events-none absolute bottom-2 left-2 w-4 h-4 opacity-80"
      >
        <path
          d="M2 10v10a2 2 0 0 0 2 2h10"
          fill="none"
          stroke={cornerStroke}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="pointer-events-none absolute bottom-2 right-2 w-4 h-4 opacity-80"
      >
        <path
          d="M22 10v10a2 2 0 0 1-2 2H10"
          fill="none"
          stroke={cornerStroke}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      {children}
    </div>
  );
};
