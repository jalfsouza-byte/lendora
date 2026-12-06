import React from 'react';
import {
  getTerritoryTileShape,
  getTrailTileSizeSpec,
  resolveTrailTileVisual,
  type TerritoryTileShapeSpec,
  type TrailTileRole,
  type TrailTileSizeSpec,
} from '@/src/components/journey/territoryTileShapes';

export interface TerritoryTileBackdropProps {
  territoryId: number;
  tileIndex?: number;
  role: TrailTileRole;
  shapeSpec?: TerritoryTileShapeSpec;
  sizeSpec?: TrailTileSizeSpec;
  fillHex: string;
  strokeHex: string;
  isCurrent: boolean;
  isHighlighted: boolean;
  isUpcomingLocked: boolean;
  isGateTile: boolean;
  isSpecial: boolean;
  isTraversed: boolean;
}

/**
 * Tactile editorial SVG tile token that adapts its silhouette, subtle variant,
 * and compact scale to each tile's territory and segment position while keeping
 * Lendora's warm ink contour, subtle bevel, and crisp readability under tile
 * numbers and icons.
 */
export const TerritoryTileBackdrop: React.FC<TerritoryTileBackdropProps> = ({
  territoryId,
  tileIndex,
  role,
  shapeSpec,
  sizeSpec,
  fillHex,
  strokeHex,
  isCurrent,
  isHighlighted,
  isUpcomingLocked,
  isGateTile,
  isSpecial,
  isTraversed,
}) => {
  const resolved =
    shapeSpec && sizeSpec
      ? null
      : typeof tileIndex === 'number'
      ? resolveTrailTileVisual({ territoryId, tileIndex, role })
      : null;

  const shape = shapeSpec ?? resolved?.shape ?? getTerritoryTileShape(territoryId);
  const size = sizeSpec ?? resolved?.size ?? getTrailTileSizeSpec(role);

  const shadowFill = isUpcomingLocked
    ? 'rgba(35, 27, 21, 0.22)'
    : isCurrent || isHighlighted || isGateTile || isSpecial || isTraversed
    ? '#231B15'
    : 'rgba(35, 27, 21, 0.32)';

  const auraStroke = isCurrent
    ? 'rgba(245, 206, 82, 0.85)'
    : isHighlighted
    ? 'rgba(214, 59, 39, 0.65)'
    : !isUpcomingLocked && isGateTile
    ? 'rgba(245, 206, 82, 0.7)'
    : null;

  const innerDetailStroke = isUpcomingLocked
    ? 'rgba(79, 67, 56, 0.18)'
    : isCurrent
    ? 'rgba(35, 27, 21, 0.22)'
    : 'rgba(250, 245, 232, 0.44)';

  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      data-testid="territory-tile-shape-svg"
      data-shape-id={shape.shapeId}
      data-shape-variant={shape.variantId}
      className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-visible ${size.visualClassName}`}
    >
      {/* Matching outer halo for current / highlighted / territory gate tiles */}
      {auraStroke && (
        <path
          d={shape.outerPath}
          fill="none"
          stroke={auraStroke}
          strokeWidth={isHighlighted ? 8.5 : 7}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}

      {/* Tactile editorial hard drop shadow following exact territory silhouette */}
      <path
        d={shape.outerPath}
        transform={`translate(0 ${size.shadowOffsetY})`}
        fill={shadowFill}
      />

      {/* Primary enameled tile body */}
      <path
        d={shape.outerPath}
        fill={fillHex}
        stroke={strokeHex}
        strokeWidth={size.strokeWidth}
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      {/* Subtle embossed inner contour */}
      <path
        d={shape.innerDetailPath}
        fill="none"
        stroke={innerDetailStroke}
        strokeWidth="1.25"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
};

export const TerritoryNextTileHalo: React.FC<{
  territoryId: number;
  tileIndex?: number;
  role: TrailTileRole;
  shapeSpec?: TerritoryTileShapeSpec;
  sizeSpec?: TrailTileSizeSpec;
  isUpcomingLocked: boolean;
}> = ({
  territoryId,
  tileIndex,
  role,
  shapeSpec,
  sizeSpec,
  isUpcomingLocked,
}) => {
  const resolved =
    shapeSpec && sizeSpec
      ? null
      : typeof tileIndex === 'number'
      ? resolveTrailTileVisual({ territoryId, tileIndex, role })
      : null;

  const shape = shapeSpec ?? resolved?.shape ?? getTerritoryTileShape(territoryId);
  const size = sizeSpec ?? resolved?.size ?? getTrailTileSizeSpec(role);

  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      data-testid="territory-next-tile-halo"
      data-shape-id={shape.shapeId}
      data-shape-variant={shape.variantId}
      className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-visible scale-[1.18] ${size.visualClassName}`}
    >
      <path
        d={shape.nextHaloPath}
        fill={isUpcomingLocked ? 'rgba(232, 224, 207, 0.36)' : 'rgba(245, 206, 82, 0.22)'}
        stroke={isUpcomingLocked ? 'rgba(140, 126, 110, 0.72)' : '#D63B27'}
        strokeWidth="2.4"
        strokeDasharray="5 4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
};
