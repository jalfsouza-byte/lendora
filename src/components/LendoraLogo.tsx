import React, { useState } from 'react';
import { BookOpen } from 'lucide-react';

export const LENDORA_LOGO_SRC = '/images/logo-lendora.png';

interface LendoraLogoProps {
  /** Compact sizes for TopNav, DesktopSidebarNav, and OnboardingView */
  size?: 'sm' | 'md' | 'lg';
  /** Wraps logo in a crisp #FAF5E8 parchment plaque when placed on dark #145338 banners */
  plaque?: boolean;
  className?: string;
  /** Optional override classes for the <img> element while preserving proportions */
  imgClassName?: string;
}

/**
 * Official Lendora brand mark.
 * Displays `/images/logo-lendora.png` and gracefully falls back to the classic
 * Fraunces serif wordmark "Lendora ." if the image asset is unavailable.
 */
export const LendoraLogo: React.FC<LendoraLogoProps> = ({
  size = 'md',
  plaque = false,
  className = '',
  imgClassName,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const imgHeightClass = {
    sm: 'h-8 sm:h-9',
    md: 'h-10',
    lg: 'h-11 sm:h-14',
  }[size];

  const fallbackTextClass = {
    sm: 'text-xl sm:text-2xl',
    md: 'text-2xl',
    lg: 'text-3xl sm:text-4xl',
  }[size];

  const emblemSizeClass = {
    sm: 'w-7 h-7',
    md: 'w-8 h-8',
    lg: 'w-10 h-10',
  }[size];

  const renderWordmark = (darkVariant: boolean) => (
    <span className="inline-flex items-center gap-2 select-none whitespace-nowrap">
      <span
        className={`${emblemSizeClass} rounded-full bg-[#F5CE52] border-2 border-[#231B15] flex items-center justify-center shrink-0`}
        aria-hidden="true"
      >
        <BookOpen className="w-4 h-4 text-[#231B15]" strokeWidth={2.4} />
      </span>
      <span
        className={`font-display font-extrabold tracking-tight leading-none ${fallbackTextClass} ${
          darkVariant ? 'text-[#FAF5E8]' : 'text-[#231B15]'
        }`}
      >
        Lendora
        <span
          className={
            darkVariant ? 'text-[#FF7866] ml-0.5' : 'text-[#D63B27] ml-0.5'
          }
        >
          .
        </span>
      </span>
    </span>
  );

  const content = imgFailed ? (
    <>
      <span className="dark:hidden">{renderWordmark(false)}</span>
      <span className="hidden dark:inline-flex">{renderWordmark(true)}</span>
    </>
  ) : (
    <>
      <img
        src={LENDORA_LOGO_SRC}
        alt="Lendora"
        onError={() => setImgFailed(true)}
        referrerPolicy="no-referrer"
        className={`${imgClassName ?? `${imgHeightClass} w-auto`} object-contain select-none block dark:hidden`}
      />
      <span className="hidden dark:inline-flex items-center py-0.5">
        {renderWordmark(true)}
      </span>
    </>
  );

  if (plaque) {
    return (
      <span
        className={`inline-flex items-center px-3.5 py-2 rounded-xl bg-[#FAF5E8] dark:bg-[#1B221E] border-2 border-[#231B15] dark:border-[#64766B] shadow-[0_3px_0_#231B15] dark:shadow-[0_3px_0_#080B09] ${className}`}
      >
        {content}
      </span>
    );
  }

  return <span className={`inline-flex items-center ${className}`}>{content}</span>;
};
