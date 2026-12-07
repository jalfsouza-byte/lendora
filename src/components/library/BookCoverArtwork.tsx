import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  Compass,
  Crown,
  Feather,
  Flame,
  Headphones,
  Leaf,
  Pause,
  Sparkles,
  Star,
} from 'lucide-react';
import type { Book } from '@/src/types/game';
import {
  getBookCoverPalette,
  getBookProgressPercent,
  type IllustratedCoverPalette,
} from './bookVisuals';

interface BookCoverArtworkProps {
  book: Pick<
    Book,
    | 'id'
    | 'title'
    | 'author'
    | 'genre'
    | 'format'
    | 'status'
    | 'currentPage'
    | 'totalPages'
    | 'completionRewardClaimed'
    | 'coverUrl'
    | 'rating'
  >;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showStatusRibbon?: boolean;
  showRatingBadge?: boolean;
  showProgressEdge?: boolean;
  onImageStatusChange?: (status: 'idle' | 'loaded' | 'error') => void;
  className?: string;
}

function CoverMotifIcon({
  motif,
  className,
}: {
  motif: IllustratedCoverPalette['motif'];
  className?: string;
}) {
  switch (motif) {
    case 'leaf':
      return <Leaf className={className} aria-hidden="true" />;
    case 'compass':
      return <Compass className={className} aria-hidden="true" />;
    case 'crown':
      return <Crown className={className} aria-hidden="true" />;
    case 'quill':
      return <Feather className={className} aria-hidden="true" />;
    case 'lantern':
      return <Flame className={className} aria-hidden="true" />;
    case 'star':
    default:
      return <Sparkles className={className} aria-hidden="true" />;
  }
}

export const BookCoverArtwork: React.FC<BookCoverArtworkProps> = ({
  book,
  size = 'md',
  showStatusRibbon = true,
  showRatingBadge = false,
  showProgressEdge = true,
  onImageStatusChange,
  className = '',
}) => {
  const [imageFailed, setImageFailed] = useState(false);
  const coverUrl =
    typeof book.coverUrl === 'string' && book.coverUrl.trim().startsWith('https://')
      ? book.coverUrl.trim()
      : null;

  useEffect(() => {
    setImageFailed(false);
    if (!coverUrl) {
      onImageStatusChange?.('idle');
    }
  }, [coverUrl, onImageStatusChange]);

  const palette = getBookCoverPalette(book);
  const pct = getBookProgressPercent(book);
  const hasCustomImage = Boolean(coverUrl && !imageFailed);

  const sizeConfig = {
    xs: {
      radius: 'rounded-lg',
      border: 'border-[1.5px]',
      spineWidth: 'w-[5px]',
      titleClass: 'text-[8px] leading-[1.08] line-clamp-3',
      authorClass: 'hidden',
      motifClass: 'w-3 h-3',
      pad: 'pl-2 pr-1.5 py-1.5',
    },
    sm: {
      radius: 'rounded-lg',
      border: 'border-[1.5px]',
      spineWidth: 'w-[7px]',
      titleClass: 'text-[10px] leading-[1.15] line-clamp-3',
      authorClass: 'text-[8px] line-clamp-1',
      motifClass: 'w-3.5 h-3.5',
      pad: 'pl-2.5 pr-2 py-2',
    },
    md: {
      radius: 'rounded-xl',
      border: 'border-2',
      spineWidth: 'w-[9px]',
      titleClass: 'text-xs sm:text-[13px] leading-[1.2] line-clamp-3',
      authorClass: 'text-[10px] line-clamp-1',
      motifClass: 'w-4 h-4',
      pad: 'pl-3.5 pr-2.5 py-2.5',
    },
    lg: {
      radius: 'rounded-2xl',
      border: 'border-2',
      spineWidth: 'w-[11px]',
      titleClass: 'text-sm sm:text-base leading-[1.22] line-clamp-4',
      authorClass: 'text-xs line-clamp-1',
      motifClass: 'w-5 h-5',
      pad: 'pl-4 pr-3 py-3.5',
    },
  }[size];

  return (
    <div className={`relative aspect-[2/3] select-none ${className}`}>
      {/* Main Book Cover Body */}
      <div
        className={`relative w-full h-full overflow-hidden ${sizeConfig.radius} ${sizeConfig.border} border-[#231B15] dark:border-[#64766B] ${
          hasCustomImage
            ? 'bg-[#E9E0CC] shadow-[0_3px_0_rgba(35,27,21,0.22),0_8px_16px_rgba(35,27,21,0.10)]'
            : 'bg-[#145338] shadow-[0_3px_0_rgba(35,27,21,0.24),0_8px_16px_rgba(35,27,21,0.12)]'
        }`}
        style={
          hasCustomImage
            ? undefined
            : {
                background: `linear-gradient(155deg, ${palette.accentHex} 0%, ${palette.baseHex} 52%, ${palette.spineHex} 100%)`,
              }
        }
      >
        {hasCustomImage ? (
          <>
            <img
              src={coverUrl!}
              alt={`Capa do livro ${book.title}`}
              referrerPolicy="no-referrer"
              loading="lazy"
              onLoad={() => onImageStatusChange?.('loaded')}
              onError={() => {
                setImageFailed(true);
                onImageStatusChange?.('error');
              }}
              className="w-full h-full object-cover object-center"
            />
            {/* Delicate editorial bookbinding crease */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(90deg, rgba(35,27,21,0.22) 0%, rgba(255,255,255,0.12) 4%, rgba(35,27,21,0.06) 7%, rgba(255,255,255,0) 12%, rgba(0,0,0,0) 94%, rgba(35,27,21,0.08) 100%)',
              }}
            />
          </>
        ) : (
          /* Illustrated Lendora Hardcover Fallback */
          <div className="relative w-full h-full flex flex-col justify-between overflow-hidden">
            {/* Hardcover spine ridge */}
            <div
              aria-hidden="true"
              className={`absolute inset-y-0 left-0 ${sizeConfig.spineWidth} border-r border-[#231B15]/35 dark:border-[#8FA396]/35`}
              style={{
                background: `linear-gradient(90deg, ${palette.spineHex} 0%, rgba(255,255,255,0.16) 65%, rgba(0,0,0,0.18) 100%)`,
              }}
            />

            {/* Subtle illustrated inner gold frame */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-[6px] right-[6px] left-[12px] rounded-[6px] border"
              style={{ borderColor: `${palette.foilHex}4D` }}
            />

            {/* Cover typography & crest */}
            <div
              className={`relative z-10 flex flex-col justify-between h-full ${sizeConfig.pad}`}
              style={{ color: palette.textHex }}
            >
              {/* Top foil band & motif */}
              <div className="flex items-center justify-between gap-1">
                <span
                  className="inline-flex items-center justify-center rounded-full p-1"
                  style={{
                    backgroundColor: 'rgba(35,27,21,0.22)',
                    color: palette.foilHex,
                  }}
                >
                  <CoverMotifIcon motif={palette.motif} className={sizeConfig.motifClass} />
                </span>
                {book.format === 'audiobook' && size !== 'xs' && (
                  <Headphones
                    className="w-3.5 h-3.5 opacity-90"
                    style={{ color: palette.foilHex }}
                    aria-label="Audiolivro"
                  />
                )}
              </div>

              {/* Book Title */}
              <div className="my-auto py-1">
                <p
                  className={`font-display font-bold break-words drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)] ${sizeConfig.titleClass}`}
                >
                  {book.title}
                </p>
              </div>

              {/* Bottom foil divider + Author */}
              <div className="space-y-1">
                <div
                  className="h-[1px] w-full rounded-full opacity-70"
                  style={{ backgroundColor: palette.foilHex }}
                />
                <p
                  className={`font-medium opacity-90 truncate ${sizeConfig.authorClass}`}
                >
                  {book.author}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Audiobook corner mark when custom image is used */}
        {hasCustomImage && book.format === 'audiobook' && size !== 'xs' && (
          <div
            title="Audiolivro"
            className="absolute bottom-2 left-2 w-6 h-6 rounded-lg border border-[#FAF5E8]/40 bg-[#231B15]/85 backdrop-blur-xs text-[#FAF5E8] flex items-center justify-center shadow-sm"
          >
            <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
          </div>
        )}

        {/* Discreet Status Indicator (non-intrusive editorial mark) */}
        {showStatusRibbon && size !== 'xs' && (
          <>
            {book.status === 'reading' && (
              <div
                title="Lendo agora"
                className="absolute top-0 right-2.5 w-5 h-6 bg-[#D63B27] border-x border-b border-[#231B15]/70 rounded-b-sm flex items-center justify-center text-[#FAF5E8] shadow-sm dark:border-[#8FA396]/50"
              >
                <Bookmark className="w-3 h-3 fill-current" aria-hidden="true" />
              </div>
            )}
            {book.status === 'completed' && (
              <div
                title="Livro concluído"
                className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[#145338] border border-[#FAF5E8]/70 flex items-center justify-center text-[#FAF5E8] shadow-sm"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.75]" aria-hidden="true" />
              </div>
            )}
            {book.status === 'paused' && (
              <div
                title="Leitura pausada"
                className="absolute top-2 right-2 w-5 h-5 rounded-md bg-[#FAF5E8]/92 border border-[#231B15]/30 flex items-center justify-center text-[#5C4C40] shadow-sm dark:bg-[#1B221E]/92 dark:border-[#8FA396]/35 dark:text-[#C9C0AE]"
              >
                <Pause className="w-3 h-3" aria-hidden="true" />
              </div>
            )}
          </>
        )}

        {/* Compact Star Rating Seal ONLY when book is rated */}
        {showRatingBadge && book.rating && book.rating >= 1 && size !== 'xs' && (
          <div
            aria-label={`Avaliação pessoal: ${book.rating} de 5 estrelas`}
            className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-[#231B15]/88 text-[#F5CE52] flex items-center gap-0.5 text-[10px] font-mono font-bold tabular-nums shadow-sm"
          >
            <Star className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
            <span>{book.rating}</span>
          </div>
        )}

        {/* Slim Reading Progress Hairline along bottom edge */}
        {showProgressEdge &&
          book.format !== 'audiobook' &&
          !book.completionRewardClaimed &&
          pct > 0 && (
            <div
              aria-hidden="true"
              className="absolute bottom-0 inset-x-0 h-[3.5px] bg-[#231B15]/45"
            >
              <div
                className="h-full bg-[#F5CE52]"
                style={{ width: `${pct}%` }}
              />
            </div>
          )}
      </div>
    </div>
  );
};
