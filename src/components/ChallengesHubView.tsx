import React from 'react';
import { ArrowLeft } from 'lucide-react';

export type ChallengesTab = 'bingo' | 'epics';

interface ChallengesHubViewProps {
  activeTab?: ChallengesTab;
  onChangeTab?: (tab: ChallengesTab) => void;
  readyBingoCount?: number;
  markedBingoCount?: number;
  eligibleEpicsCount?: number;
  activeEpicsCount?: number;
  bingoContent: React.ReactNode;
  epicsContent?: React.ReactNode;
  onBack?: () => void;
  backLabel?: string;
}

export const ChallengesHubView: React.FC<ChallengesHubViewProps> = ({
  bingoContent,
  onBack,
  backLabel = 'Voltar',
}) => {
  return (
    <div className="w-full" data-testid="challenges-hub-bingo-only">
      {onBack && (
        <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 -mb-2">
          <button
            type="button"
            data-testid="challenges-back-button"
            onClick={onBack}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border-2 border-[#231B15]/30 bg-[#F2EBD9] hover:bg-[#F5CE52] hover:border-[#231B15] text-xs font-extrabold text-[#231B15] inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:text-[#F5EFE1]"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{backLabel}</span>
          </button>
        </div>
      )}
      {bingoContent}
    </div>
  );
};
