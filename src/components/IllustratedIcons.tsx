import React from 'react';
import {
  BookOpen,
  Compass,
  Crown,
  Flame,
  Grid2x2,
  KeyRound,
  LampFloor,
  ScrollText,
  Sparkles,
  Star,
  Trophy,
  Coffee,
  Droplets,
  Gem,
  Flag,
  Eye,
} from 'lucide-react';
import {
  BoardPawnStandee,
  CharacterBustAvatar,
} from '@/src/components/CharacterMascots';
import type {
  BingoCellCategory,
  MissionCategory,
  PawnId,
  TileKind,
  TrophyDefinition,
} from '@/src/types/game';

import type { PawnBadgeSummary } from '@/src/components/pawnVisuals';
import type { CoinCosmeticId } from '@/src/types/coins';
import type { MascotMood } from '@/src/components/mascotExpressionHelpers';

interface PawnAvatarProps {
  pawnId: PawnId;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  outlineColor?: string;
  isCurrentUser?: boolean;
  badges?: PawnBadgeSummary;
  mood?: MascotMood;
  className?: string;
}

export const PawnAvatar: React.FC<PawnAvatarProps> = ({
  pawnId,
  size = 'md',
  outlineColor,
  isCurrentUser = false,
  badges,
  mood,
  className = '',
}) => (
  <CharacterBustAvatar
    pawnId={pawnId}
    size={size}
    outlineColor={outlineColor}
    isCurrentUser={isCurrentUser}
    badges={badges}
    mood={mood}
    className={className}
  />
);

interface BoardPawnTokenProps {
  pawnId: PawnId;
  isMoving?: boolean;
  isCelebrating?: boolean;
  isRecentlyMoved?: boolean;
  isCurrentUser?: boolean;
  playerName?: string;
  outlineColor?: string;
  badges?: PawnBadgeSummary;
  equippedFrameId?: CoinCosmeticId | null;
  equippedAccessoryId?: CoinCosmeticId | null;
  lapNumber?: number;
  showLapBadge?: boolean;
  /** Architectural multi-pawn slot support for co-occupancy on the same tile */
  slotIndex?: number;
  slotCount?: number;
  ariaLabel?: string;
  ariaExpanded?: boolean;
  isCurrentTileTrigger?: boolean;
  onClick?: () => void;
}

export const BoardPawnToken: React.FC<BoardPawnTokenProps> = ({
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
}) => (
  <BoardPawnStandee
    pawnId={pawnId}
    isMoving={isMoving}
    isCelebrating={isCelebrating}
    isRecentlyMoved={isRecentlyMoved}
    isCurrentUser={isCurrentUser}
    playerName={playerName}
    outlineColor={outlineColor}
    badges={badges}
    equippedFrameId={equippedFrameId}
    equippedAccessoryId={equippedAccessoryId}
    lapNumber={lapNumber}
    showLapBadge={showLapBadge}
    slotIndex={slotIndex}
    slotCount={slotCount}
    ariaLabel={ariaLabel}
    ariaExpanded={ariaExpanded}
    isCurrentTileTrigger={isCurrentTileTrigger}
    onClick={onClick}
  />
);

export const TileSpecialIcon: React.FC<{
  kind: TileKind;
  className?: string;
}> = ({ kind, className = 'w-4 h-4' }) => {
  switch (kind) {
    case 'start':
      return <Flag className={className} />;
    case 'challenge':
      return <Grid2x2 className={className} />;
    case 'fountain':
      return <Droplets className={className} />;
    case 'chest':
      return <Gem className={className} />;
    case 'portal':
      return <Sparkles className={className} />;
    case 'tavern':
      return <Coffee className={className} />;
    case 'observatory':
      return <Compass className={className} />;
    case 'finish':
      return <Crown className={className} />;
    default:
      return null;
  }
};

export const MissionCategoryEmblem: React.FC<{
  category: MissionCategory;
  className?: string;
}> = ({ category, className = 'w-4 h-4' }) => {
  switch (category) {
    case 'free_reading':
      return <BookOpen className={className} />;
    case 'focus_challenge':
      return <Eye className={className} />;
    case 'literary_exploration':
      return <Compass className={className} />;
  }
};

export const BingoCategoryEmblem: React.FC<{
  category: BingoCellCategory;
  className?: string;
}> = ({ category, className = 'w-3.5 h-3.5' }) => {
  switch (category) {
    case 'session':
      return <Flame className={className} />;
    case 'book':
      return <BookOpen className={className} />;
    case 'manual':
      return <Sparkles className={className} />;
  }
};

export const TrophyEmblem: React.FC<{
  iconKind: TrophyDefinition['iconKind'];
  unlocked: boolean;
}> = ({ iconKind, unlocked }) => {
  const iconProps = {
    className: `w-7 h-7 ${unlocked ? 'text-[#231915]' : 'text-[#7c6a5c]'}`,
    strokeWidth: 2.1,
  };

  const renderIcon = () => {
    switch (iconKind) {
      case 'compass':
        return <Compass {...iconProps} />;
      case 'book':
        return <BookOpen {...iconProps} />;
      case 'crown':
        return <Crown {...iconProps} />;
      case 'flame':
        return <Flame {...iconProps} />;
      case 'star':
        return <Star {...iconProps} />;
      case 'grid':
        return <Grid2x2 {...iconProps} />;
      case 'key':
        return <KeyRound {...iconProps} />;
      case 'lantern':
        return <LampFloor {...iconProps} />;
      case 'scroll':
        return <ScrollText {...iconProps} />;
      case 'trophy':
      default:
        return <Trophy {...iconProps} />;
    }
  };

  return (
    <div
      className={`w-14 h-14 rounded-xl border-2 border-[#231915] flex items-center justify-center shrink-0 transition-colors dark:border-[#64766B] ${
        unlocked
          ? 'bg-gradient-to-br from-[#f8d35c] via-[#e5a00d] to-[#c78008] shadow-[0_3px_0_#231915] dark:shadow-[0_3px_0_#080B09]'
          : 'bg-[#e6d7b4]/70 opacity-65'
      }`}
    >
      {renderIcon()}
    </div>
  );
};
