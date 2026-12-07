import React from 'react';
import {
  CLUB_EMBLEM_OPTIONS,
  type ClubEmblemId,
} from '@/src/types/club';

interface ClubEmblemBadgeProps {
  emblemId: ClubEmblemId;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'w-10 h-10 rounded-xl',
  md: 'w-14 h-14 rounded-2xl',
  lg: 'w-16 h-16 rounded-2xl',
};

export const ClubEmblemBadge: React.FC<ClubEmblemBadgeProps> = ({
  emblemId,
  size = 'md',
  className = '',
}) => {
  const meta =
    CLUB_EMBLEM_OPTIONS.find((e) => e.id === emblemId) ??
    CLUB_EMBLEM_OPTIONS[0];

  return (
    <div
      className={`${SIZE_CLASSES[size]} border-2 border-[#231915] shadow-[0_3px_0_#231915] flex items-center justify-center shrink-0 relative overflow-hidden dark:border-[#64766B] dark:shadow-[0_3px_0_#080B09] ${className}`}
      style={{ backgroundColor: meta.bgHex }}
      aria-hidden="true"
    >
      {/* Subtle parchment-ink inner rim */}
      <div className="absolute inset-[3px] rounded-[inherit] border border-white/25 pointer-events-none" />

      <svg
        viewBox="0 0 48 48"
        className="w-[74%] h-[74%] relative z-10 drop-shadow-[0_1.5px_0_rgba(35,25,21,0.55)]"
        fill="none"
      >
        {emblemId === 'owl_crest' && (
          <g stroke="#231915" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path
              d="M11 9h26v17c0 8.5-5.6 13.8-13 16-7.4-2.2-13-7.5-13-16V9Z"
              fill={meta.accentHex}
            />
            <path d="M16 18c2-3 4.5-3 6.5-1h3c2-2 4.5-2 6.5 1v5c0 4.5-3.5 8-8 8s-8-3.5-8-8v-5Z" fill="#fdf9ef" />
            <circle cx="20.5" cy="22" r="2.3" fill="#231915" />
            <circle cx="27.5" cy="22" r="2.3" fill="#231915" />
            <path d="M22.5 26l1.5 2.2 1.5-2.2Z" fill="#d63628" />
          </g>
        )}

        {emblemId === 'compass_rose' && (
          <g stroke="#231915" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="24" cy="24" r="16" fill="#fdf9ef" />
            <path d="M24 6l4.2 13.8L42 24l-13.8 4.2L24 42l-4.2-13.8L6 24l13.8-4.2L24 6Z" fill={meta.accentHex} />
            <path d="M24 11l2.8 10.2L24 24l-2.8-2.8L24 11Z" fill="#d63628" />
            <circle cx="24" cy="24" r="3" fill="#231915" />
          </g>
        )}

        {emblemId === 'lantern_keep' && (
          <g stroke="#231915" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 10h10l3 5H16l3-5Z" fill="#231915" />
            <path d="M24 6v4" stroke={meta.accentHex} strokeWidth="2.6" />
            <rect x="16" y="15" width="16" height="20" rx="3" fill={meta.accentHex} />
            <path d="M24 19c3 3.2 4 5.7 4 7.7a4 4 0 1 1-8 0c0-2 1-4.5 4-7.7Z" fill="#fdf9ef" />
            <rect x="14" y="35" width="20" height="5" rx="2" fill="#231915" />
          </g>
        )}

        {emblemId === 'book_tree' && (
          <g stroke="#231915" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 32c5-2.5 10-2.5 15 0 5-2.5 10-2.5 15 0v7c-5-2.5-10-2.5-15 0-5-2.5-10-2.5-15 0v-7Z" fill="#fdf9ef" />
            <path d="M24 32V20" stroke="#7c2d12" strokeWidth="3" />
            <circle cx="24" cy="15" r="7" fill={meta.accentHex} />
            <circle cx="17" cy="20" r="5" fill="#86efac" />
            <circle cx="31" cy="20" r="5" fill="#86efac" />
          </g>
        )}

        {emblemId === 'dragon_quill' && (
          <g stroke="#231915" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M36 9c-10 1-19 9-21 21l-5 8 8-5c12-2 20-11 21-21-1-1.5-1.5-2-3-3Z" fill={meta.accentHex} />
            <path d="M12 36L31 17" stroke="#231915" strokeWidth="2.2" />
            <path d="M22 18l5 1M18 23l5 1" stroke="#fdf9ef" strokeWidth="2" />
            <circle cx="33" cy="34" r="4.5" fill="#d63628" />
          </g>
        )}

        {emblemId === 'star_tower' && (
          <g stroke="#231915" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 40l2-18h12l2 18H16Z" fill="#fdf9ef" />
            <path d="M15 22l9-10 9 10H15Z" fill={meta.accentHex} />
            <path d="M24 6l1.4 3 3.2.4-2.3 2.1.6 3.1-2.9-1.6-2.9 1.6.6-3.1-2.3-2.1 3.2-.4L24 6Z" fill="#f8d35c" />
            <rect x="21.5" y="29" width="5" height="11" rx="2.5" fill="#312e81" />
          </g>
        )}
      </svg>
    </div>
  );
};
