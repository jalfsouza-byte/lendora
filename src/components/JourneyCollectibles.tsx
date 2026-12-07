import React from 'react';
import type {
  JourneyAchievementRecord,
  TrophyDefinition,
} from '@/src/types/game';

export type ChallengeTileVisualState =
  | 'undiscovered'
  | 'discovered'
  | 'eligible'
  | 'stamped';

/**
 * Illustrated token rendered inside or beside one of the 8 Challenge Tiles.
 * Never relies on color alone: each state uses a distinct silhouette & emblem.
 */
export const ChallengeTileBadge: React.FC<{
  state: ChallengeTileVisualState;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ state, size = 'md', className = '' }) => {
  const dim =
    size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-14 h-14' : 'w-10 h-10';

  if (state === 'stamped') {
    // Crimson scalloped wax seal with embossed golden check/quill mark
    return (
      <svg
        viewBox="0 0 48 48"
        className={`${dim} shrink-0 drop-shadow-[0_2px_0_rgba(35,25,21,0.75)] ${className}`}
        aria-hidden="true"
      >
        <path
          d="M24 3 C27 3 29 5.5 32 5 C35 4.5 37.5 7 38.5 9.8 C41.5 11 43 14 42.2 17 C44.8 19 45 22.5 43.5 25 C45 27.8 44 31.2 41.5 33 C41.8 36 39.5 39 36.5 39.6 C35 42.5 31.8 44 28.8 43.2 C26.5 45.4 22.8 45.4 20.2 43.4 C17.2 44.4 13.8 43 12.2 40.2 C9.2 39.8 6.8 37.2 7 34 C4.4 32.2 3.4 28.8 4.8 25.8 C3 23.2 3.4 19.6 5.8 17.5 C5 14.5 6.5 11.2 9.4 10 C10.4 7 13 4.8 16.2 5.2 C18.8 3.2 21.4 3 24 3 Z"
          fill="#d63628"
          stroke="#231915"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <circle
          cx="24"
          cy="24"
          r="13.5"
          fill="#b5251a"
          stroke="#f8d35c"
          strokeWidth="1.8"
          strokeDasharray="3 2"
        />
        <path
          d="M17 24.5 L22 29.5 L31.5 19"
          fill="none"
          stroke="#fdf9ef"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (state === 'eligible') {
    // Gleaming golden sealed card with 4-point star ready to stamp
    return (
      <svg
        viewBox="0 0 48 48"
        className={`${dim} shrink-0 drop-shadow-[0_2px_0_rgba(35,25,21,0.75)] ${className}`}
        aria-hidden="true"
      >
        <rect
          x="7"
          y="6"
          width="34"
          height="36"
          rx="7"
          fill="#f8d35c"
          stroke="#231915"
          strokeWidth="2.6"
        />
        <rect
          x="11"
          y="10"
          width="26"
          height="28"
          rx="4"
          fill="#fdf9ef"
          stroke="#b45309"
          strokeWidth="1.6"
        />
        <path
          d="M24 14 L26.6 21.4 L34 24 L26.6 26.6 L24 34 L21.4 26.6 L14 24 L21.4 21.4 Z"
          fill="#d63628"
          stroke="#231915"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <circle cx="24" cy="24" r="2.6" fill="#f8d35c" />
      </svg>
    );
  }

  if (state === 'discovered') {
    // Open literary challenge medallion (revealed & saved/active)
    return (
      <svg
        viewBox="0 0 48 48"
        className={`${dim} shrink-0 drop-shadow-[0_2px_0_rgba(35,25,21,0.65)] ${className}`}
        aria-hidden="true"
      >
        <rect
          x="8"
          y="7"
          width="32"
          height="34"
          rx="6"
          fill="#fdf9ef"
          stroke="#231915"
          strokeWidth="2.5"
        />
        <path
          d="M14 14 H34 M14 20 H28"
          stroke="#1f56d6"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle
          cx="29"
          cy="30"
          r="6.5"
          fill="#e5a00d"
          stroke="#231915"
          strokeWidth="2"
        />
        <path
          d="M29 26.5 V33.5 M25.5 30 H32.5"
          stroke="#231915"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // Undiscovered: sealed mystery parchment scroll card
  return (
    <svg
      viewBox="0 0 48 48"
      className={`${dim} shrink-0 drop-shadow-[0_2px_0_rgba(35,25,21,0.5)] ${className}`}
      aria-hidden="true"
    >
      <rect
        x="9"
        y="8"
        width="30"
        height="32"
        rx="6"
        fill="#ebdcb9"
        stroke="#231915"
        strokeWidth="2.4"
      />
      <path
        d="M9 17 L24 26 L39 17"
        fill="none"
        stroke="#231915"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle
        cx="24"
        cy="26"
        r="5.5"
        fill="#f8d35c"
        stroke="#231915"
        strokeWidth="2"
      />
      <text
        x="24"
        y="29.5"
        textAnchor="middle"
        fontSize="9"
        fontWeight="800"
        fill="#231915"
      >
        ?
      </text>
    </svg>
  );
};

/**
 * Illustrated Relic Artifact with locked mysterious silhouette vs colorful unlocked form.
 */
export const RelicArtifactArtwork: React.FC<{
  relicId: string;
  unlocked: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ relicId, unlocked, size = 'md', className = '' }) => {
  const dim =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-16 h-16' : 'w-11 h-11';
  const fillPrimary = unlocked ? '#f8d35c' : '#6b5c4f';
  const fillSecondary = unlocked ? '#d63628' : '#4a3f36';
  const fillAccent = unlocked ? '#1f56d6' : '#857466';
  const stroke = unlocked ? '#231915' : '#3a3029';

  if (relicId === 'relic_golden_bookmark') {
    return (
      <svg
        viewBox="0 0 56 56"
        className={`${dim} shrink-0 ${
          unlocked ? 'drop-shadow-[0_2px_0_#231915]' : 'opacity-80'
        } ${className}`}
        aria-hidden="true"
      >
        <circle
          cx="28"
          cy="28"
          r="24"
          fill={unlocked ? '#fdf9ef' : '#dfd2b5'}
          stroke={stroke}
          strokeWidth="2.6"
          strokeDasharray={unlocked ? undefined : '4 3'}
        />
        {/* Golden Bookmark Ribbon */}
        <path
          d="M19 11 H37 V43 L28 36 L19 43 Z"
          fill={fillPrimary}
          stroke={stroke}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <circle
          cx="28"
          cy="20"
          r="4.2"
          fill={fillSecondary}
          stroke={stroke}
          strokeWidth="1.8"
        />
        <path
          d="M28 24.5 L28 31"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
        />
        {!unlocked && (
          <path
            d="M24 27 H32 V33 H24 Z"
            fill="#fdf9ef"
            stroke="#231915"
            strokeWidth="1.6"
          />
        )}
      </svg>
    );
  }

  if (relicId === 'relic_brass_spyglass') {
    return (
      <svg
        viewBox="0 0 56 56"
        className={`${dim} shrink-0 ${
          unlocked ? 'drop-shadow-[0_2px_0_#231915]' : 'opacity-80'
        } ${className}`}
        aria-hidden="true"
      >
        <circle
          cx="28"
          cy="28"
          r="24"
          fill={unlocked ? '#edf4ff' : '#dfd2b5'}
          stroke={stroke}
          strokeWidth="2.6"
          strokeDasharray={unlocked ? undefined : '4 3'}
        />
        {/* Brass Spyglass Telescope */}
        <g transform="rotate(-32 28 28)">
          <rect
            x="10"
            y="24"
            width="13"
            height="8"
            rx="2"
            fill={fillSecondary}
            stroke={stroke}
            strokeWidth="2.2"
          />
          <rect
            x="22"
            y="22.5"
            width="13"
            height="11"
            rx="2"
            fill={fillPrimary}
            stroke={stroke}
            strokeWidth="2.2"
          />
          <rect
            x="34"
            y="20.5"
            width="11"
            height="15"
            rx="2.5"
            fill={fillAccent}
            stroke={stroke}
            strokeWidth="2.2"
          />
          <line
            x1="41"
            y1="23"
            x2="41"
            y2="33"
            stroke="#fdf9ef"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
        {unlocked && (
          <circle cx="40" cy="14" r="3" fill="#f8d35c" stroke="#231915" strokeWidth="1.4" />
        )}
      </svg>
    );
  }

  // Default: relic_dome_key (Chave da Cúpula)
  return (
    <svg
      viewBox="0 0 56 56"
      className={`${dim} shrink-0 ${
        unlocked ? 'drop-shadow-[0_2px_0_#231915]' : 'opacity-80'
      } ${className}`}
      aria-hidden="true"
    >
      <circle
        cx="28"
        cy="28"
        r="24"
        fill={unlocked ? '#fef5db' : '#dfd2b5'}
        stroke={stroke}
        strokeWidth="2.6"
        strokeDasharray={unlocked ? undefined : '4 3'}
      />
      <circle
        cx="20"
        cy="28"
        r="8.5"
        fill={fillPrimary}
        stroke={stroke}
        strokeWidth="2.4"
      />
      <circle
        cx="20"
        cy="28"
        r="3.4"
        fill={unlocked ? '#fdf9ef' : '#dfd2b5'}
        stroke={stroke}
        strokeWidth="1.8"
      />
      <path
        d="M28.5 28 H44 M37 28 V35 M42 28 V33.5"
        fill="none"
        stroke={stroke}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M28.5 28 H44"
        fill="none"
        stroke={fillPrimary}
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
};

/**
 * Illustrated Miniature Trophy Pedestal / Statue / Plaque for Journey Map.
 */
export const TrophyPedestalArtwork: React.FC<{
  iconKind?: TrophyDefinition['iconKind'] | string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ iconKind = 'trophy', size = 'md', className = '' }) => {
  const dim =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-16 h-16' : 'w-11 h-11';

  const renderTopSilhouette = () => {
    switch (iconKind) {
      case 'crown':
        return (
          <path
            d="M15 30 L17 16 L24 22 L28 12 L32 22 L39 16 L41 30 Z"
            fill="#f8d35c"
            stroke="#231915"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        );
      case 'book':
        return (
          <g>
            <path
              d="M15 31 L15 16 Q28 12 28 19 Q28 12 41 16 L41 31 Q28 27 28 32 Q28 27 15 31 Z"
              fill="#187a4e"
              stroke="#231915"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <line x1="28" y1="18" x2="28" y2="31" stroke="#fdf9ef" strokeWidth="1.8" />
          </g>
        );
      case 'star':
        return (
          <polygon
            points="28,10 31.8,19.5 42,20.2 34,26.8 36.6,36.5 28,31 19.4,36.5 22,26.8 14,20.2 24.2,19.5"
            fill="#f8d35c"
            stroke="#231915"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        );
      case 'compass':
        return (
          <g>
            <circle cx="28" cy="23" r="10.5" fill="#fdf9ef" stroke="#231915" strokeWidth="2.2" />
            <polygon points="28,15 31,23 28,31 25,23" fill="#d63628" stroke="#231915" strokeWidth="1.5" />
          </g>
        );
      case 'scroll':
        return (
          <g>
            <rect x="17" y="14" width="22" height="19" rx="3" fill="#fdf9ef" stroke="#231915" strokeWidth="2.2" />
            <rect x="14" y="13" width="28" height="4.5" rx="2" fill="#e5a00d" stroke="#231915" strokeWidth="1.8" />
            <line x1="21" y1="22" x2="35" y2="22" stroke="#1f56d6" strokeWidth="2" strokeLinecap="round" />
            <line x1="21" y1="27" x2="31" y2="27" stroke="#1f56d6" strokeWidth="2" strokeLinecap="round" />
          </g>
        );
      case 'grid':
        return (
          <g>
            <rect x="17" y="13" width="22" height="20" rx="3" fill="#f8d35c" stroke="#231915" strokeWidth="2.2" />
            <path d="M24.3 13 V33 M31.6 13 V33 M17 20 H39 M17 26.5 H39" stroke="#231915" strokeWidth="1.8" />
          </g>
        );
      case 'flame':
        return (
          <path
            d="M28 11 C34 18 38 23 36 30 C35 34 31.5 36 28 36 C24.5 36 21 34 20 30 C18 24 22 19 24 16 C24 20 26 21 26 21 C26 17 26.5 14 28 11 Z"
            fill="#d63628"
            stroke="#231915"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        );
      case 'lantern':
        return (
          <g>
            <rect x="20" y="16" width="16" height="17" rx="3" fill="#f8d35c" stroke="#231915" strokeWidth="2.2" />
            <path d="M18 16 H38 L34 11 H22 Z" fill="#1f56d6" stroke="#231915" strokeWidth="2" strokeLinejoin="round" />
            <circle cx="28" cy="24.5" r="3.5" fill="#fdf9ef" />
          </g>
        );
      default:
        // Classic Golden Cup Trophy
        return (
          <g>
            <path
              d="M18 14 H38 V22 C38 28 33.5 32 28 32 C22.5 32 18 28 18 22 Z"
              fill="#f8d35c"
              stroke="#231915"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <path
              d="M18 17 H13 C13 23 15.5 25 19 25 M38 17 H43 C43 23 40.5 25 37 25"
              fill="none"
              stroke="#231915"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <rect x="25.5" y="31.5" width="5" height="5.5" fill="#e5a00d" stroke="#231915" strokeWidth="1.8" />
          </g>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 56 56"
      className={`${dim} shrink-0 drop-shadow-[0_2px_0_#231915] ${className}`}
      aria-hidden="true"
    >
      {/* Stone & Brass Pedestal */}
      <rect
        x="11"
        y="37"
        width="34"
        height="11"
        rx="3"
        fill="#ebdcb9"
        stroke="#231915"
        strokeWidth="2.4"
      />
      <rect
        x="15"
        y="40.5"
        width="26"
        height="4"
        rx="1.5"
        fill="#e5a00d"
        stroke="#231915"
        strokeWidth="1.4"
      />
      {renderTopSilhouette()}
    </svg>
  );
};

/**
 * Illustrated Personal Reward Gift / Treasure Chest.
 * When `isPrivateRedacted` is true (other player's private reward in future clubs),
 * renders a neutral sealed parcel without exposing personal text.
 */
export const PersonalRewardGiftArtwork: React.FC<{
  claimed?: boolean;
  isPrivateRedacted?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({
  claimed = false,
  isPrivateRedacted = false,
  size = 'md',
  className = '',
}) => {
  const dim =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-16 h-16' : 'w-11 h-11';
  const boxFill = isPrivateRedacted
    ? '#ebdcb9'
    : claimed
    ? '#bfe9c8'
    : '#f8d35c';
  const ribbonFill = isPrivateRedacted
    ? '#6b5c4f'
    : claimed
    ? '#187a4e'
    : '#d63628';

  return (
    <svg
      viewBox="0 0 56 56"
      className={`${dim} shrink-0 drop-shadow-[0_2px_0_#231915] ${className}`}
      aria-hidden="true"
    >
      {/* Gift Chest Body */}
      <rect
        x="11"
        y="24"
        width="34"
        height="22"
        rx="4"
        fill={boxFill}
        stroke="#231915"
        strokeWidth="2.4"
      />
      {/* Gift Lid */}
      <rect
        x="8"
        y="17"
        width="40"
        height="8.5"
        rx="3"
        fill={boxFill}
        stroke="#231915"
        strokeWidth="2.4"
      />
      {/* Vertical Ribbon */}
      <rect
        x="24.5"
        y="17"
        width="7"
        height="29"
        fill={ribbonFill}
        stroke="#231915"
        strokeWidth="2"
      />
      {/* Ribbon Bow */}
      <path
        d="M28 17 C22 8 14 11 18 17 Z M28 17 C34 8 42 11 38 17 Z"
        fill={ribbonFill}
        stroke="#231915"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      {claimed && !isPrivateRedacted && (
        <circle
          cx="43"
          cy="42"
          r="7.5"
          fill="#187a4e"
          stroke="#231915"
          strokeWidth="2"
        />
      )}
      {claimed && !isPrivateRedacted && (
        <path
          d="M39.5 42 L42 44.5 L46.5 39.5"
          fill="none"
          stroke="#fdf9ef"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
};

/**
 * Illustrated Territory Completion Archway Monument.
 */
export const TerritoryMonumentArtwork: React.FC<{
  territoryId?: number;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ territoryId = 1, size = 'md', className = '' }) => {
  const dim =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-16 h-16' : 'w-11 h-11';
  const bannerColor =
    territoryId === 1
      ? '#187a4e'
      : territoryId === 2
      ? '#1f56d6'
      : territoryId === 3
      ? '#4338ca'
      : '#b45309';

  return (
    <svg
      viewBox="0 0 56 56"
      className={`${dim} shrink-0 drop-shadow-[0_2px_0_#231915] ${className}`}
      aria-hidden="true"
    >
      <path
        d="M12 46 V24 A16 16 0 0 1 44 24 V46 Z"
        fill="#fdf9ef"
        stroke="#231915"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M19 46 V28 A9 9 0 0 1 37 28 V46 Z"
        fill={bannerColor}
        stroke="#231915"
        strokeWidth="2.2"
      />
      <polygon
        points="28,7 31,15 25,15"
        fill="#f8d35c"
        stroke="#231915"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <rect
        x="8"
        y="44"
        width="40"
        height="5"
        rx="2"
        fill="#ebdcb9"
        stroke="#231915"
        strokeWidth="2"
      />
    </svg>
  );
};

/**
 * Illustrated Lap Completion Monument (Royal Library Dome Plaque at Casa 40).
 */
export const LapMonumentArtwork: React.FC<{
  lapNumber?: number | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ lapNumber = 1, size = 'md', className = '' }) => {
  const dim =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-16 h-16' : 'w-11 h-11';

  return (
    <svg
      viewBox="0 0 56 56"
      className={`${dim} shrink-0 drop-shadow-[0_2px_0_#231915] ${className}`}
      aria-hidden="true"
    >
      <path
        d="M12 28 A16 16 0 0 1 44 28 Z"
        fill="#d63628"
        stroke="#231915"
        strokeWidth="2.4"
      />
      <rect
        x="10"
        y="28"
        width="36"
        height="18"
        rx="3"
        fill="#fdf9ef"
        stroke="#231915"
        strokeWidth="2.4"
      />
      <polygon
        points="28,5 32,13 24,13"
        fill="#f8d35c"
        stroke="#231915"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <text
        x="28"
        y="41"
        textAnchor="middle"
        fontSize="12"
        fontWeight="800"
        fill="#231915"
      >
        V{lapNumber ?? 1}
      </text>
    </svg>
  );
};

/**
 * Reusable Collectible Component ready for future cosmetic virtual character items
 * (bookmarks, cloaks, lanterns, medallions) without implementing a store or currency.
 */
export const VirtualCollectibleArtwork: React.FC<{
  variant?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ size = 'md', className = '' }) => {
  const dim =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-16 h-16' : 'w-11 h-11';

  return (
    <svg
      viewBox="0 0 56 56"
      className={`${dim} shrink-0 drop-shadow-[0_2px_0_#231915] ${className}`}
      aria-hidden="true"
    >
      <polygon
        points="28,6 45,16 45,38 28,48 11,38 11,16"
        fill="#4338ca"
        stroke="#231915"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <polygon
        points="28,13 38,19 38,34 28,40 18,34 18,19"
        fill="#f8d35c"
        stroke="#231915"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="28" cy="26.5" r="5" fill="#fdf9ef" stroke="#231915" strokeWidth="1.8" />
    </svg>
  );
};

/**
 * Unified Artwork Dispatcher for any JourneyAchievementRecord.
 */
export const AchievementArtwork: React.FC<{
  achievement: JourneyAchievementRecord;
  claimedReward?: boolean;
  isPrivateRedacted?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({
  achievement,
  claimedReward = false,
  isPrivateRedacted = false,
  size = 'md',
  className = '',
}) => {
  switch (achievement.kind) {
    case 'bingo_stamp':
      return (
        <ChallengeTileBadge state="stamped" size={size} className={className} />
      );
    case 'relic':
      return (
        <RelicArtifactArtwork
          relicId={achievement.sourceId}
          unlocked={true}
          size={size}
          className={className}
        />
      );
    case 'personal_reward':
      return (
        <PersonalRewardGiftArtwork
          claimed={claimedReward}
          isPrivateRedacted={isPrivateRedacted}
          size={size}
          className={className}
        />
      );
    case 'territory_milestone': {
      const parsedId = Number(
        (achievement.visualVariant || achievement.sourceId).replace(/\D/g, '')
      );
      return (
        <TerritoryMonumentArtwork
          territoryId={parsedId >= 1 && parsedId <= 4 ? parsedId : 1}
          size={size}
          className={className}
        />
      );
    }
    case 'lap_milestone':
      return (
        <LapMonumentArtwork
          lapNumber={achievement.lapNumber}
          size={size}
          className={className}
        />
      );
    case 'virtual_collectible':
      return (
        <VirtualCollectibleArtwork
          variant={achievement.visualVariant}
          size={size}
          className={className}
        />
      );
    case 'trophy':
    default:
      return (
        <TrophyPedestalArtwork
          iconKind={achievement.visualVariant}
          size={size}
          className={className}
        />
      );
  }
};

/**
 * Tactile clickable marker placed beside a tile.
 * Automatically groups multiple achievements on the same tile into a clean single cluster with numeric badge.
 */
export const TileAchievementCluster: React.FC<{
  achievements: JourneyAchievementRecord[];
  claimedRewardIds: Set<string>;
  currentPlayerId: string;
  onInspect: (achievements: JourneyAchievementRecord[]) => void;
}> = ({ achievements, claimedRewardIds, currentPlayerId, onInspect }) => {
  if (achievements.length === 0) return null;

  // Pick the most prominent collectible for the top face of the stack
  const priorityOrder: Record<JourneyAchievementRecord['kind'], number> = {
    personal_reward: 6,
    relic: 5,
    lap_milestone: 4,
    trophy: 3,
    bingo_stamp: 2,
    virtual_collectible: 1.5,
    territory_milestone: 1,
  };
  const sorted = [...achievements].sort(
    (a, b) => (priorityOrder[b.kind] ?? 0) - (priorityOrder[a.kind] ?? 0)
  );
  const lead = sorted[0];
  const isRedacted = Boolean(
    lead.isPrivate && lead.playerId !== currentPlayerId
  );
  const isClaimed =
    lead.kind === 'personal_reward' && claimedRewardIds.has(lead.sourceId);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onInspect(sorted);
      }}
      aria-label={
        sorted.length === 1
          ? `Conquista: ${isRedacted ? 'Recompensa pessoal' : lead.title}`
          : `${sorted.length} conquistas registradas nesta casa`
      }
      className="group relative min-w-[44px] min-h-[44px] rounded-2xl border-2 border-[#231915] bg-[#fdf9ef] p-1 flex items-center justify-center shadow-[0_3px_0_#231915] cursor-pointer hover:scale-105 active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5a00d] dark:border-[#64766B] dark:bg-[#1E2621] dark:shadow-[0_3px_0_#080B09]"
    >
      <AchievementArtwork
        achievement={lead}
        claimedReward={isClaimed}
        isPrivateRedacted={isRedacted}
        size="sm"
      />
      {sorted.length > 1 && (
        <span className="absolute -top-2 -right-2 min-w-[20px] h-5 px-1 rounded-full border-2 border-[#231915] bg-[#d63628] text-[#fdf9ef] font-mono text-[10px] font-bold flex items-center justify-center tabular-nums shadow-[0_2px_0_#231915] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]">
          {sorted.length}
        </span>
      )}
    </button>
  );
};
