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
  Star,
  Trophy,
} from 'lucide-react';
import type { TrophyDefinition } from '@/src/types/game';
import type { TrophyEmblemFrame } from './trophyProgress';

interface TrophyReliquaryEmblemProps {
  iconKind: TrophyDefinition['iconKind'];
  unlocked: boolean;
  accentHex?: string;
  frame?: TrophyEmblemFrame;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_MAP = {
  sm: { box: 'w-14 h-14', icon: 'w-6 h-6' },
  md: { box: 'w-[76px] h-[76px]', icon: 'w-7 h-7' },
  lg: { box: 'w-28 h-28', icon: 'w-11 h-11' },
};

export const TrophyReliquaryEmblem: React.FC<TrophyReliquaryEmblemProps> = ({
  iconKind,
  unlocked,
  accentHex = '#D9910F',
  frame = 'medallion',
  size = 'md',
}) => {
  const dims = SIZE_MAP[size];
  const iconColor = unlocked ? '#231B15' : '#6F5D4E';

  const renderCenterIcon = () => {
    const props = {
      className: `${dims.icon} relative z-10`,
      style: { color: iconColor },
      strokeWidth: unlocked ? 2.2 : 1.8,
      'aria-hidden': true as const,
    };

    switch (iconKind) {
      case 'compass':
        return <Compass {...props} />;
      case 'book':
        return <BookOpen {...props} />;
      case 'crown':
        return <Crown {...props} />;
      case 'flame':
        return <Flame {...props} />;
      case 'star':
        return <Star {...props} />;
      case 'grid':
        return <Grid2x2 {...props} />;
      case 'key':
        return <KeyRound {...props} />;
      case 'lantern':
        return <LampFloor {...props} />;
      case 'scroll':
        return <ScrollText {...props} />;
      case 'trophy':
      default:
        return <Trophy {...props} />;
    }
  };

  const outerFill = unlocked ? accentHex : '#E8DEC7';
  const innerFill = unlocked ? '#FAF5E8' : '#F2EBD9';
  const medalCenterFill = unlocked ? '#F5CE52' : '#EAE0CA';
  const inkStroke = unlocked ? '#231B15' : '#7B6959';

  return (
    <div
      className={`${dims.box} relative flex items-center justify-center shrink-0 select-none`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 100 100"
        className="absolute inset-0 w-full h-full overflow-visible"
        fill="none"
      >
        {frame === 'shield' && (
          <>
            <path
              d="M16 14 H84 V52 C84 74 66 86 50 94 C34 86 16 74 16 52 Z"
              fill={unlocked ? '#231B15' : 'none'}
              transform={unlocked ? 'translate(0, 3)' : undefined}
              opacity={unlocked ? 0.9 : 0}
            />
            <path
              d="M16 14 H84 V52 C84 74 66 86 50 94 C34 86 16 74 16 52 Z"
              fill={outerFill}
              stroke={inkStroke}
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
            <path
              d="M24 22 H76 V51 C76 68 62 78 50 84 C38 78 24 68 24 51 Z"
              fill={medalCenterFill}
              stroke={inkStroke}
              strokeWidth="2"
              strokeDasharray={unlocked ? undefined : '4 3'}
            />
            <circle cx="50" cy="20" r="2.5" fill={innerFill} />
          </>
        )}

        {frame === 'wax_seal' && (
          <>
            <circle
              cx="50"
              cy="53"
              r="42"
              fill={unlocked ? '#231B15' : 'none'}
              opacity={unlocked ? 0.9 : 0}
            />
            <path
              d="M50 6 L58 11 L68 9 L73 17 L83 20 L85 30 L93 37 L91 47 L95 56 L89 64 L90 74 L81 79 L78 88 L68 89 L61 96 L50 93 L39 96 L32 89 L22 88 L19 79 L10 74 L11 64 L5 56 L9 47 L7 37 L15 30 L17 20 L27 17 L32 9 L42 11 Z"
              fill={outerFill}
              stroke={inkStroke}
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <circle
              cx="50"
              cy="50"
              r="31"
              fill={medalCenterFill}
              stroke={inkStroke}
              strokeWidth="2.2"
            />
            <circle
              cx="50"
              cy="50"
              r="25"
              fill={innerFill}
              stroke={inkStroke}
              strokeWidth="1.4"
              strokeDasharray="3 3"
            />
          </>
        )}

        {frame === 'compass_rose' && (
          <>
            <circle
              cx="50"
              cy="53"
              r="41"
              fill={unlocked ? '#231B15' : 'none'}
              opacity={unlocked ? 0.9 : 0}
            />
            <circle
              cx="50"
              cy="50"
              r="41"
              fill={outerFill}
              stroke={inkStroke}
              strokeWidth="3.2"
            />
            {/* Cardinal points */}
            <polygon points="50,5 54,15 46,15" fill={unlocked ? '#F5CE52' : '#B7A795'} stroke={inkStroke} strokeWidth="1.5" />
            <polygon points="50,95 54,85 46,85" fill={unlocked ? '#F5CE52' : '#B7A795'} stroke={inkStroke} strokeWidth="1.5" />
            <polygon points="5,50 15,46 15,54" fill={unlocked ? '#F5CE52' : '#B7A795'} stroke={inkStroke} strokeWidth="1.5" />
            <polygon points="95,50 85,46 85,54" fill={unlocked ? '#F5CE52' : '#B7A795'} stroke={inkStroke} strokeWidth="1.5" />
            <circle
              cx="50"
              cy="50"
              r="30"
              fill={medalCenterFill}
              stroke={inkStroke}
              strokeWidth="2"
            />
            <circle
              cx="50"
              cy="50"
              r="24"
              fill={innerFill}
              stroke={inkStroke}
              strokeWidth="1.3"
              strokeDasharray={unlocked ? '2 4' : '4 4'}
            />
          </>
        )}

        {frame === 'bookplate' && (
          <>
            <rect
              x="12"
              y="15"
              width="76"
              height="76"
              rx="14"
              fill={unlocked ? '#231B15' : 'none'}
              opacity={unlocked ? 0.9 : 0}
            />
            <rect
              x="12"
              y="12"
              width="76"
              height="76"
              rx="14"
              fill={outerFill}
              stroke={inkStroke}
              strokeWidth="3.2"
            />
            <rect
              x="20"
              y="20"
              width="60"
              height="60"
              rx="9"
              fill={medalCenterFill}
              stroke={inkStroke}
              strokeWidth="2"
            />
            <rect
              x="25"
              y="25"
              width="50"
              height="50"
              rx="6"
              fill={innerFill}
              stroke={inkStroke}
              strokeWidth="1.2"
              strokeDasharray={unlocked ? undefined : '4 3'}
            />
          </>
        )}

        {frame === 'medallion' && (
          <>
            <circle
              cx="50"
              cy="53"
              r="42"
              fill={unlocked ? '#231B15' : 'none'}
              opacity={unlocked ? 0.9 : 0}
            />
            <circle
              cx="50"
              cy="50"
              r="42"
              fill={outerFill}
              stroke={inkStroke}
              strokeWidth="3.2"
            />
            <circle
              cx="50"
              cy="50"
              r="33"
              fill={medalCenterFill}
              stroke={inkStroke}
              strokeWidth="2.2"
            />
            <circle
              cx="50"
              cy="50"
              r="26"
              fill={innerFill}
              stroke={inkStroke}
              strokeWidth="1.4"
              strokeDasharray="3 3"
            />
          </>
        )}
      </svg>

      {renderCenterIcon()}
    </div>
  );
};
