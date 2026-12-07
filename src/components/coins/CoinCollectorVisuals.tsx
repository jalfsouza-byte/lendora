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

export type MascotAccessoryPlacement = 'bust' | 'eyes' | 'head';

export interface MascotBustAccessoryCalibration {
  /** Vertical offset in viewBox (0..100) units to sit cleanly below each mascot's chin */
  offsetY: number;
  /** Subtle uniform scale around (50, 64) to match shoulder/chest proportion */
  scale: number;
}

export interface MascotEyesAccessoryCalibration {
  leftCx: number;
  rightCx: number;
  cy: number;
  radius: number;
  bridgeArcY: number;
  templeSpread: number;
  /** Thin dark ink rim with optional subtle antique brass inner glint for mascots that already feature dark eye outlines */
  brassHighlight: boolean;
}

export interface MascotHeadAccessoryCalibration {
  cx: number;
  brimY: number;
  scale: number;
  rotateDeg: number;
}

interface HouseTiePalette {
  bladeFill: string;
  knotFill: string;
  stripeFill: string;
  stripeAccentFill: string;
}

const HOUSE_TIE_PALETTES: Partial<Record<MascotAccessoryCosmeticId, HouseTiePalette>> = {
  acc_tie_house_burgundy_gold: {
    bladeFill: '#7A1C24',
    knotFill: '#92232D',
    stripeFill: '#F2C14E',
    stripeAccentFill: '#FAF0C8',
  },
  acc_tie_house_emerald_silver: {
    bladeFill: '#14593C',
    knotFill: '#1B6E4B',
    stripeFill: '#DCE2E8',
    stripeAccentFill: '#F6F8FA',
  },
  acc_tie_house_sapphire_bronze: {
    bladeFill: '#1D4273',
    knotFill: '#27548F',
    stripeFill: '#C88446',
    stripeAccentFill: '#E8B67D',
  },
  acc_tie_house_amber_obsidian: {
    bladeFill: '#E5AE24',
    knotFill: '#F2BE38',
    stripeFill: '#2B2521',
    stripeAccentFill: '#4A403A',
  },
};

export function getAccessoryPlacement(
  accessoryId: CoinCosmeticId | string | null | undefined
): MascotAccessoryPlacement {
  if (accessoryId === 'acc_glasses_round_scholar') return 'eyes';
  if (accessoryId === 'acc_hat_apprentice') return 'head';
  return 'bust';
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

/**
 * Calibrated eye-frame coordinates per mascot (in 100×100 square bust space)
 * so classic thin-rimmed round glasses frame each mascot's eyes cleanly
 * without obstructing pupils, expressions, beaks, snouts, or whiskers.
 */
export function getAccessoryEyesCalibration(
  pawnId: PawnId
): MascotEyesAccessoryCalibration {
  switch (pawnId) {
    case 'fox':
      return {
        leftCx: 40.4,
        rightCx: 59.6,
        cy: 43.0,
        radius: 6.8,
        bridgeArcY: 41.6,
        templeSpread: 6.5,
        brassHighlight: false,
      };
    case 'cat':
      return {
        leftCx: 41.0,
        rightCx: 59.0,
        cy: 37.5,
        radius: 7.0,
        bridgeArcY: 36.2,
        templeSpread: 6.4,
        brassHighlight: false,
      };
    case 'frog':
      return {
        leftCx: 37.6,
        rightCx: 62.4,
        cy: 23.8,
        radius: 5.7,
        bridgeArcY: 22.0,
        templeSpread: 4.0,
        brassHighlight: false,
      };
    case 'wolf':
      return {
        leftCx: 42.0,
        rightCx: 58.0,
        cy: 36.6,
        radius: 7.1,
        bridgeArcY: 35.4,
        templeSpread: 5.4,
        brassHighlight: true,
      };
    case 'turtle':
      return {
        leftCx: 39.8,
        rightCx: 60.2,
        cy: 32.6,
        radius: 7.3,
        bridgeArcY: 31.2,
        templeSpread: 5.0,
        brassHighlight: false,
      };
    case 'owl':
    default:
      return {
        leftCx: 42.1,
        rightCx: 57.9,
        cy: 33.6,
        radius: 7.3,
        bridgeArcY: 32.6,
        templeSpread: 4.8,
        brassHighlight: true,
      };
  }
}

/**
 * Calibrated crown placement per mascot (in 100×100 square bust space)
 * so the discreet pointed apprentice hat sits between ears/eye-bumps or atop
 * the smooth dome without conflicting with ears, beak, snout, or turtle shell.
 */
export function getAccessoryHeadCalibration(
  pawnId: PawnId
): MascotHeadAccessoryCalibration {
  switch (pawnId) {
    case 'fox':
      return { cx: 50, brimY: 23.0, scale: 0.64, rotateDeg: -3 };
    case 'cat':
      return { cx: 50, brimY: 22.5, scale: 0.62, rotateDeg: -3 };
    case 'frog':
      return { cx: 50, brimY: 20.5, scale: 0.56, rotateDeg: -5 };
    case 'wolf':
      return { cx: 50, brimY: 19.0, scale: 0.62, rotateDeg: -3 };
    case 'turtle':
      return { cx: 50, brimY: 18.0, scale: 0.76, rotateDeg: -4 };
    case 'owl':
    default:
      return { cx: 50, brimY: 16.5, scale: 0.66, rotateDeg: -4 };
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
 * Crisp standalone editorial inline SVG icon representing a mascot accessory
 * (used in Profile badges and compact labels).
 */
export const MascotAccessoryGlyph: React.FC<{
  accessoryId: CoinCosmeticId;
  className?: string;
}> = ({ accessoryId, className = 'w-5 h-5' }) => {
  if (accessoryId === 'acc_glasses_round_scholar') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <line x1="2.5" y1="15.5" x2="5" y2="15.5" stroke="#231B15" strokeWidth="1.9" strokeLinecap="round" />
        <line x1="27" y1="15.5" x2="29.5" y2="15.5" stroke="#231B15" strokeWidth="1.9" strokeLinecap="round" />
        <circle cx="10.2" cy="16" r="5.3" fill="#FAF5E8" fillOpacity="0.45" stroke="#231B15" strokeWidth="2" />
        <circle cx="21.8" cy="16" r="5.3" fill="#FAF5E8" fillOpacity="0.45" stroke="#231B15" strokeWidth="2" />
        <path d="M15.4 15.5Q16 14.3 16.6 15.5" fill="none" stroke="#231B15" strokeWidth="1.9" strokeLinecap="round" />
        <path d="M7.8 13.7a2.8 2.8 0 0 1 2.2-1" fill="none" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M19.4 13.7a2.8 2.8 0 0 1 2.2-1" fill="none" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    );
  }

  const houseTie = HOUSE_TIE_PALETTES[accessoryId as MascotAccessoryCosmeticId];
  if (houseTie) {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <polygon
          points="13.5,10.5 18.5,10.5 21.2,23 16,28.2 10.8,23"
          fill={houseTie.bladeFill}
          stroke="#231B15"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <line x1="12.7" y1="15.2" x2="19.2" y2="13.2" stroke={houseTie.stripeFill} strokeWidth="2.3" />
        <line x1="11.9" y1="20.1" x2="20.1" y2="17.8" stroke={houseTie.stripeFill} strokeWidth="2.3" />
        <line x1="13.0" y1="24.5" x2="19.4" y2="22.6" stroke={houseTie.stripeFill} strokeWidth="2" />
        <polygon
          points="11.8,4.8 20.2,4.8 18.5,10.8 13.5,10.8"
          fill={houseTie.knotFill}
          stroke="#231B15"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (accessoryId === 'acc_scarf_academy_striped') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <path
          d="M17.5 15h7v10.8l-1.4-1.2-1.4 1.3-1.4-1.3-1.4 1.3-1.4-1.2V15Z"
          fill="#7A1C24"
          stroke="#231B15"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <rect x="18.5" y="18.2" width="5" height="2.4" fill="#F2C14E" />
        <rect x="18.5" y="22.1" width="5" height="2" fill="#F2C14E" />
        <rect
          x="4.5"
          y="9.2"
          width="23"
          height="8"
          rx="4"
          fill="#7A1C24"
          stroke="#231B15"
          strokeWidth="2"
        />
        <rect x="9.2" y="10.2" width="3.2" height="6" fill="#F2C14E" />
        <rect x="15.4" y="10.2" width="3.2" height="6" fill="#F2C14E" />
        <rect x="21.5" y="10.2" width="2.8" height="6" fill="#F2C14E" />
      </svg>
    );
  }

  if (accessoryId === 'acc_hat_apprentice') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <path
          d="M4 23.2Q16 26.8 28 23.2Q28.8 20.6 24.4 19.6Q16 17.8 7.6 19.6Q3.2 20.6 4 23.2Z"
          fill="#382B47"
          stroke="#231B15"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M8.8 19.8C10.5 12.6 13.5 7 19.2 5.4C22.2 4.5 24 6.6 22.3 8.8C20.8 10.6 21.8 15.2 23.4 19.8Z"
          fill="#473759"
          stroke="#231B15"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M9.6 19.4Q16 21 22.6 19.4L21.9 16.5Q16 18 10.3 16.5Z"
          fill="#E5B53B"
          stroke="#231B15"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <rect x="14.2" y="16.8" width="3.6" height="2.8" rx="0.6" fill="#FAF5E8" stroke="#231B15" strokeWidth="1.2" />
      </svg>
    );
  }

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
 * Lightweight inline SVG accessory worn directly on the mascot bust/eyes/head.
 * Calibrated per mascot to sit cleanly without obscuring expressions or altering
 * the original mascot artwork. Purely visual (zero gameplay bonus).
 */
export const MascotBustAccessoryOverlay: React.FC<{
  pawnId: PawnId;
  accessoryId: CoinCosmeticId | null | undefined;
  compact?: boolean;
}> = ({ pawnId, accessoryId, compact = false }) => {
  if (!isMascotAccessoryId(accessoryId)) return null;
  const placement = getAccessoryPlacement(accessoryId);
  const strokeW = compact ? 2.8 : 2.3;

  if (placement === 'eyes' && accessoryId === 'acc_glasses_round_scholar') {
    const cal = getAccessoryEyesCalibration(pawnId);
    const rimStrokeW = compact ? 2.1 : 1.7;
    const leftInnerX = cal.leftCx + cal.radius;
    const rightInnerX = cal.rightCx - cal.radius;
    const leftOuterX = cal.leftCx - cal.radius;
    const rightOuterX = cal.rightCx + cal.radius;

    return (
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        data-testid="mascot-bust-accessory-overlay"
        data-accessory-id={accessoryId}
        data-accessory-placement="eyes"
        className="pointer-events-none absolute inset-0 w-full h-full z-10 overflow-visible"
      >
        <g>
          {/* Subtle temple arms hugging the sides of the head */}
          <line
            x1={Math.max(18, leftOuterX - cal.templeSpread)}
            y1={cal.cy - 0.6}
            x2={leftOuterX}
            y2={cal.cy - 0.3}
            stroke="#231B15"
            strokeWidth={rimStrokeW}
            strokeLinecap="round"
          />
          <line
            x1={rightOuterX}
            y1={cal.cy - 0.3}
            x2={Math.min(82, rightOuterX + cal.templeSpread)}
            y2={cal.cy - 0.6}
            stroke="#231B15"
            strokeWidth={rimStrokeW}
            strokeLinecap="round"
          />

          {/* Curved nose bridge */}
          <path
            d={`M ${leftInnerX} ${cal.cy - 0.2} Q 50 ${cal.bridgeArcY} ${rightInnerX} ${cal.cy - 0.2}`}
            fill="none"
            stroke="#231B15"
            strokeWidth={rimStrokeW}
            strokeLinecap="round"
          />

          {/* Left & right thin-rimmed circular lenses (transparent so eyes stay 100% expressive) */}
          <circle
            cx={cal.leftCx}
            cy={cal.cy}
            r={cal.radius}
            fill="#FAF5E8"
            fillOpacity="0.12"
            stroke="#231B15"
            strokeWidth={rimStrokeW}
          />
          <circle
            cx={cal.rightCx}
            cy={cal.cy}
            r={cal.radius}
            fill="#FAF5E8"
            fillOpacity="0.12"
            stroke="#231B15"
            strokeWidth={rimStrokeW}
          />

          {/* Subtle antique-brass inner rim accent for crisp separation on mascots with dark eye rings */}
          {cal.brassHighlight && (
            <>
              <circle
                cx={cal.leftCx}
                cy={cal.cy}
                r={cal.radius + 0.9}
                fill="none"
                stroke="#E5B53B"
                strokeWidth={compact ? 1.15 : 0.95}
                opacity="0.92"
              />
              <circle
                cx={cal.rightCx}
                cy={cal.cy}
                r={cal.radius + 0.9}
                fill="none"
                stroke="#E5B53B"
                strokeWidth={compact ? 1.15 : 0.95}
                opacity="0.92"
              />
              <path
                d={`M ${leftInnerX} ${cal.cy - 0.2} Q 50 ${cal.bridgeArcY} ${rightInnerX} ${cal.cy - 0.2}`}
                fill="none"
                stroke="#E5B53B"
                strokeWidth={compact ? 1.0 : 0.85}
                strokeLinecap="round"
              />
            </>
          )}

          {/* Crisp tiny upper-left glass specular glint (far from center pupils) */}
          <path
            d={`M ${cal.leftCx - cal.radius * 0.56} ${cal.cy - cal.radius * 0.36} A ${cal.radius * 0.65} ${cal.radius * 0.65} 0 0 1 ${cal.leftCx - cal.radius * 0.16} ${cal.cy - cal.radius * 0.64}`}
            fill="none"
            stroke="#FFFFFF"
            strokeOpacity="0.7"
            strokeWidth={compact ? 1.15 : 1.0}
            strokeLinecap="round"
          />
          <path
            d={`M ${cal.rightCx - cal.radius * 0.56} ${cal.cy - cal.radius * 0.36} A ${cal.radius * 0.65} ${cal.radius * 0.65} 0 0 1 ${cal.rightCx - cal.radius * 0.16} ${cal.cy - cal.radius * 0.64}`}
            fill="none"
            stroke="#FFFFFF"
            strokeOpacity="0.7"
            strokeWidth={compact ? 1.15 : 1.0}
            strokeLinecap="round"
          />
        </g>
      </svg>
    );
  }

  if (placement === 'head' && accessoryId === 'acc_hat_apprentice') {
    const headCal = getAccessoryHeadCalibration(pawnId);
    const hatStrokeW = compact ? 3.2 : 2.6;

    return (
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        data-testid="mascot-bust-accessory-overlay"
        data-accessory-id={accessoryId}
        data-accessory-placement="head"
        className="pointer-events-none absolute inset-0 w-full h-full z-10 overflow-visible"
      >
        <g
          transform={`translate(${headCal.cx} ${headCal.brimY}) rotate(${headCal.rotateDeg}) scale(${headCal.scale}) translate(-50 0)`}
        >
          {/* Curved felt brim */}
          <path
            d="M27.5 1.2Q50 6 72.5 1.2Q74.4 -2.8 66.8 -4.6Q50 -7.6 33.2 -4.6Q25.6 -2.8 27.5 1.2Z"
            fill="#382B47"
            stroke="#231B15"
            strokeWidth={hatStrokeW}
            strokeLinejoin="round"
          />
          {/* Gently bent pointed wizard cone */}
          <path
            d="M35.5 -4.2C38.5 -14.5 43.8 -23.5 53.5 -26.2C58.8 -27.7 62.6 -24.2 59.5 -20.2C56.8 -16.8 59.4 -10.2 64.5 -4.2Z"
            fill="#473759"
            stroke="#231B15"
            strokeWidth={hatStrokeW}
            strokeLinejoin="round"
          />
          {/* Cozy stitched crown highlight crease */}
          <path
            d="M42.5 -10.5C45.2 -16.2 48.8 -20.5 53.8 -22.2"
            fill="none"
            stroke="#6A5682"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          {/* Warm golden apprentice hatband */}
          <path
            d="M36.4 -4.2Q50 -1.2 63.6 -4.2L62.3 -8.8Q50 -6 37.7 -8.8Z"
            fill="#E5B53B"
            stroke="#231B15"
            strokeWidth={compact ? 2.4 : 2.0}
            strokeLinejoin="round"
          />
          {/* Center brass buckle */}
          <rect
            x="46.6"
            y="-8.2"
            width="6.8"
            height="5.2"
            rx="1.2"
            fill="#FAF5E8"
            stroke="#231B15"
            strokeWidth={compact ? 2.1 : 1.7}
          />
          <rect
            x="48.5"
            y="-6.9"
            width="3"
            height="2.6"
            rx="0.5"
            fill="#382B47"
          />
        </g>
      </svg>
    );
  }

  const { offsetY, scale } = getAccessoryBustCalibration(pawnId);

  const renderHouseTie = (palette: HouseTiePalette) => (
    <g>
      {/* Tapered house tie blade */}
      <polygon
        points="46.2,65.2 53.8,65.2 56.8,79.2 50,85 43.2,79.2"
        fill={palette.bladeFill}
        stroke="#231B15"
        strokeWidth={strokeW}
        strokeLinejoin="round"
      />
      {/* Crisp alternating diagonal house stripes (mathematically bounded inside the blade, zero clipPath IDs) */}
      <line
        x1="46.1"
        y1="70.4"
        x2="54.2"
        y2="68.2"
        stroke={palette.stripeFill}
        strokeWidth="2.35"
        strokeLinecap="butt"
      />
      <line
        x1="45.1"
        y1="75.3"
        x2="55.3"
        y2="72.6"
        stroke={palette.stripeFill}
        strokeWidth="2.35"
        strokeLinecap="butt"
      />
      <line
        x1="44.3"
        y1="79.7"
        x2="55.9"
        y2="76.7"
        stroke={palette.stripeFill}
        strokeWidth="2.2"
        strokeLinecap="butt"
      />
      {/* Delicate secondary thread glint beside middle house stripe */}
      <line
        x1="45.6"
        y1="72.8"
        x2="54.7"
        y2="70.4"
        stroke={palette.stripeAccentFill}
        strokeWidth="0.9"
        opacity="0.7"
      />
      {/* Re-stroke blade perimeter cleanly over stripe ends so #231B15 ink outline stays razor-sharp */}
      <polygon
        points="46.2,65.2 53.8,65.2 56.8,79.2 50,85 43.2,79.2"
        fill="none"
        stroke="#231B15"
        strokeWidth={strokeW}
        strokeLinejoin="round"
      />
      {/* Classic school collar knot */}
      <polygon
        points="44.6,59.8 55.4,59.8 53.7,66 46.3,66"
        fill={palette.knotFill}
        stroke="#231B15"
        strokeWidth={strokeW}
        strokeLinejoin="round"
      />
    </g>
  );

  const renderBustPiece = () => {
    const houseTiePalette = HOUSE_TIE_PALETTES[accessoryId];
    if (houseTiePalette) {
      return renderHouseTie(houseTiePalette);
    }

    switch (accessoryId) {
      case 'acc_scarf_academy_striped':
        return (
          <g>
            {/* Draped knit tail on right chest with two-color academy blocks & fringe tassels */}
            <path
              d="M54.5 67.2h10.2v13.2h-10.2V67.2Z"
              fill="#7A1C24"
              stroke="#231B15"
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            <rect x="55.6" y="70.8" width="8" height="2.8" fill="#F2C14E" />
            <rect x="55.6" y="76.2" width="8" height="2.6" fill="#F2C14E" />
            {/* Re-stroke tail outline cleanly */}
            <path
              d="M54.5 67.2h10.2v13.2h-10.2V67.2Z"
              fill="none"
              stroke="#231B15"
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            {/* Cozy gold fringe tassels */}
            <path
              d="M56.2 80.6v3.4M58.5 80.6v3.7M60.8 80.6v3.7M63.1 80.6v3.4"
              stroke="#231B15"
              strokeWidth={compact ? 2.4 : 2.1}
              strokeLinecap="round"
            />
            <path
              d="M56.2 80.8v3M58.5 80.8v3.3M60.8 80.8v3.3M63.1 80.8v3"
              stroke="#F2C14E"
              strokeWidth="1.15"
              strokeLinecap="round"
            />
            {/* Snug curved neck wrap below chin */}
            <path
              d="M28 60.8C36 65.2 64 65.2 72 60.8C74.2 63.8 73.4 68.8 70.2 70.3C61.8 73.8 38.2 73.8 29.8 70.3C26.6 68.8 25.8 63.8 28 60.8Z"
              fill="#7A1C24"
              stroke="#231B15"
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            {/* Bold two-tone gold knit bands across collar wrap */}
            <path
              d="M36.5 63.8v7.1M44.2 64.9v7.2M52.4 64.9v7.2M60.8 64.2v7.0"
              stroke="#F2C14E"
              strokeWidth="3.3"
              strokeLinecap="butt"
            />
            {/* Clean outer dark ink outline over bands */}
            <path
              d="M28 60.8C36 65.2 64 65.2 72 60.8C74.2 63.8 73.4 68.8 70.2 70.3C61.8 73.8 38.2 73.8 29.8 70.3C26.6 68.8 25.8 63.8 28 60.8Z"
              fill="none"
              stroke="#231B15"
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
          </g>
        );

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
      data-accessory-placement="bust"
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
      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#231B15] dark:text-[#F5EFE1]"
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
