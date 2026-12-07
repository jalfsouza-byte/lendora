import React from 'react';
import { BookOpen, HandHeart, X } from 'lucide-react';
import { PawnAvatar } from '@/src/components/IllustratedIcons';
import { getPlayerPawnColor } from '@/src/components/pawnVisuals';
import { formatIncomingNudgeHeadline } from '@/src/firebase/clubNudgesHelpers';
import type { ClubMember, ClubNudge } from '@/src/types/club';

interface ClubNudgeBannerProps {
  nudges: ClubNudge[];
  members?: ClubMember[];
  clubName?: string | null;
  onStartReading: () => void;
  onDismiss: () => void;
  className?: string;
}

/**
 * Prominent, warm editorial in-app encouragement card shown when a clubmate
 * sends a friendly nudge ("Dar toque"). Highlights sender mascot & nickname,
 * club name, and a direct one-tap shortcut to "Ler" with clear dismiss controls
 * without blocking navigation.
 */
export const ClubNudgeBanner: React.FC<ClubNudgeBannerProps> = ({
  nudges,
  members,
  clubName,
  onStartReading,
  onDismiss,
  className = '',
}) => {
  if (nudges.length === 0) return null;

  const latest = nudges[0];
  const secondarySender = nudges.find((n) => n.senderUid !== latest.senderUid) ?? null;
  const headline = formatIncomingNudgeHeadline(nudges, members);
  const invitationCopy = clubName
    ? `No clube ${clubName} · Bora ler uns minutinhos hoje e manter a chama acesa?`
    : 'Bora ler uns minutinhos hoje e manter a chama acesa?';

  return (
    <section
      data-testid="club-nudge-banner"
      role="status"
      aria-live="polite"
      aria-label="Lembrete de incentivo do clube"
      className={`rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_4px_0_#231B15] overflow-hidden dark:border-[#64766B] dark:bg-[#1B221E] dark:shadow-[0_4px_0_#080B09] ${className}`}
    >
      {/* Editorial Marigold Header Bar */}
      <div className="bg-[#F5CE52] text-[#231B15] px-4 py-2 border-b-2 border-[#231B15] flex items-center justify-between gap-2 dark:border-[#231B15]">
        <div className="flex items-center gap-2 min-w-0 text-xs font-extrabold">
          <HandHeart className="w-4 h-4 text-[#231B15] shrink-0 dark:text-[#F5EFE1]" aria-hidden="true" />
          <span className="truncate">
            Toque do Clube
            {clubName ? ` · ${clubName}` : ''}
            {nudges.length > 1 ? ` · ${nudges.length} incentivos` : ''}
          </span>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dispensar toque do clube"
          className="min-w-[32px] min-h-[32px] -mr-1 rounded-lg border border-[#231B15]/25 bg-[#FAF5E8]/85 hover:bg-[#FAF5E8] text-[#231B15] flex items-center justify-center cursor-pointer transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#8FA396]/35 dark:bg-[#1B221E]/85 dark:hover:bg-[#2B3630] dark:text-[#F5EFE1]"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Main Content Body */}
      <div className="p-3.5 sm:p-4 bg-[#FAF5E8] flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 dark:bg-[#1B221E]">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
          {/* Sender Mascot Avatar Frame */}
          <div className="relative flex items-center shrink-0">
            <div className="p-1 rounded-2xl bg-[#F2EBD9] border-2 border-[#231B15] shadow-[0_2px_0_#231B15] dark:bg-[#212A25] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]">
              <PawnAvatar
                pawnId={latest.senderPawnId}
                size="md"
                outlineColor={getPlayerPawnColor(latest.senderUid, false).contourHex}
              />
            </div>

            {secondarySender && (
              <div className="-ml-3 p-0.5 rounded-xl bg-[#F2EBD9] border-2 border-[#231B15] shadow-[0_2px_0_#231B15] dark:bg-[#212A25] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]">
                <PawnAvatar
                  pawnId={secondarySender.senderPawnId}
                  size="sm"
                  outlineColor={
                    getPlayerPawnColor(secondarySender.senderUid, false).contourHex
                  }
                />
              </div>
            )}

            <span
              aria-hidden="true"
              className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#145338] border-2 border-[#231B15] text-[#F5CE52] flex items-center justify-center shadow-[0_1px_0_#231B15] dark:border-[#64766B] dark:shadow-[0_1px_0_#080B09]"
            >
              <HandHeart className="w-3.5 h-3.5" />
            </span>
          </div>

          {/* Sender Headline & Warm Reading Invitation */}
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-display text-base sm:text-[17px] font-bold text-[#231B15] leading-snug dark:text-[#F5EFE1]">
              {headline}
            </p>
            <p className="text-xs sm:text-[13px] font-medium text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
              {invitationCopy}
            </p>
          </div>
        </div>

        {/* Direct Read CTA & Clear Non-Blocking Dismiss */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onStartReading}
            className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl border-2 border-[#231B15] bg-[#145338] hover:bg-[#0f412b] active:translate-y-0.5 text-[#FAF5E8] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-[0_3px_0_#231B15] whitespace-nowrap transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52] dark:border-[#64766B] dark:shadow-[0_3px_0_#080B09]"
          >
            <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Ler</span>
          </button>

          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] px-3 py-2 rounded-xl border-2 border-[#231B15]/25 bg-[#F2EBD9] hover:bg-[#e7dec7] text-[#231B15] text-xs font-bold cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
          >
            Dispensar
          </button>
        </div>
      </div>
    </section>
  );
};
