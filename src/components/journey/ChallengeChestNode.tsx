import React, { useEffect } from 'react';
import {
  Check,
  Clock,
  Lock,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import type { BoardChallengeChestDefinition } from '@/src/config/boardConfig';
import type {
  ChallengeChestEvaluation,
  ChallengeChestStatus,
} from '@/src/types/coins';
import { CoinIcon } from '@/src/components/coins/CoinCollectorVisuals';

interface ChallengeChestArtworkProps {
  status: ChallengeChestStatus;
  className?: string;
}

/**
 * Hand-crafted editorial SVG treasure chest matching Lendora's cardstock palette
 * (#FAF5E8, #F2EBD9, #231B15, #145338, #F5CE52).
 */
export const ChallengeChestArtwork: React.FC<ChallengeChestArtworkProps> = ({
  status,
  className = 'w-12 h-11',
}) => {
  const isLocked = status === 'locked';
  const isOpened = status === 'opened';
  const isActive = status === 'in_progress' || status === 'ready_to_open';

  const woodBody = isLocked ? '#9B8C7B' : '#8C4E23';
  const woodLid = isLocked ? '#B1A393' : '#A9622F';
  const brass = isLocked ? '#CFC4B2' : '#F5CE52';
  const brassDark = isLocked ? '#918474' : '#B47608';

  return (
    <svg
      viewBox="0 0 64 56"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      {/* Subtle ground shadow */}
      <ellipse cx="32" cy="50" rx="22" ry="4" fill="#231B15" opacity="0.18" />

      {isOpened ? (
        <>
          {/* Open lid tilted back */}
          <path
            d="M 10 22 C 12 10 20 6 32 6 C 44 6 52 10 54 22 Z"
            fill={woodLid}
            stroke="#231B15"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <rect
            x="16"
            y="8"
            width="5"
            height="14"
            rx="1"
            fill={brass}
            stroke="#231B15"
            strokeWidth="1.6"
          />
          <rect
            x="43"
            y="8"
            width="5"
            height="14"
            rx="1"
            fill={brass}
            stroke="#231B15"
            strokeWidth="1.6"
          />
          {/* Coins gleaming inside open chest */}
          <circle cx="24" cy="24" r="5" fill="#F5CE52" stroke="#231B15" strokeWidth="1.6" />
          <circle cx="32" cy="22" r="5.5" fill="#FFE07A" stroke="#231B15" strokeWidth="1.6" />
          <circle cx="40" cy="24" r="5" fill="#F5CE52" stroke="#231B15" strokeWidth="1.6" />
          {/* Chest lower box */}
          <rect
            x="9"
            y="24"
            width="46"
            height="23"
            rx="5"
            fill={woodBody}
            stroke="#231B15"
            strokeWidth="2.4"
          />
          {/* Brass horizontal rim & vertical straps */}
          <rect
            x="9"
            y="24"
            width="46"
            height="5"
            fill={brass}
            stroke="#231B15"
            strokeWidth="1.8"
          />
          <rect
            x="16"
            y="24"
            width="5"
            height="23"
            fill={brass}
            stroke="#231B15"
            strokeWidth="1.6"
          />
          <rect
            x="43"
            y="24"
            width="5"
            height="23"
            fill={brass}
            stroke="#231B15"
            strokeWidth="1.6"
          />
          {/* Opened emerald seal */}
          <circle
            cx="50"
            cy="14"
            r="8"
            fill="#145338"
            stroke="#231B15"
            strokeWidth="2"
          />
          <path
            d="M 46.5 14 L 49 16.5 L 53.8 11.5"
            stroke="#FAF5E8"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          {/* Sparkle hint for available / ready chests */}
          {(status === 'available' || status === 'ready_to_open') && (
            <>
              <path
                d="M 52 7 L 53.5 10.5 L 57 12 L 53.5 13.5 L 52 17 L 50.5 13.5 L 47 12 L 50.5 10.5 Z"
                fill="#F5CE52"
                stroke="#231B15"
                strokeWidth="1.2"
              />
              <circle cx="11" cy="11" r="2.2" fill="#F5CE52" stroke="#231B15" strokeWidth="1" />
            </>
          )}

          {/* Closed domed lid */}
          <path
            d="M 10 26 C 10 15 18 11 32 11 C 46 11 54 15 54 26 Z"
            fill={woodLid}
            stroke="#231B15"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          {/* Chest lower box */}
          <rect
            x="10"
            y="26"
            width="44"
            height="21"
            rx="4.5"
            fill={woodBody}
            stroke="#231B15"
            strokeWidth="2.4"
          />
          {/* Brass straps */}
          <rect
            x="16"
            y="13"
            width="5"
            height="34"
            rx="1"
            fill={brass}
            stroke="#231B15"
            strokeWidth="1.6"
          />
          <rect
            x="43"
            y="13"
            width="5"
            height="34"
            rx="1"
            fill={brass}
            stroke="#231B15"
            strokeWidth="1.6"
          />
          {/* Center metal band */}
          <rect
            x="10"
            y="24"
            width="44"
            height="5"
            fill={brass}
            stroke="#231B15"
            strokeWidth="1.8"
          />
          {/* Brass clasp */}
          <rect
            x="27"
            y="22"
            width="10"
            height="12"
            rx="2.5"
            fill={brass}
            stroke="#231B15"
            strokeWidth="2"
          />
          <circle cx="32" cy="27.5" r="1.8" fill={brassDark} />
          <rect x="31.1" y="28.5" width="1.8" height="3" rx="0.6" fill={brassDark} />

          {/* Active emerald indicator dot */}
          {isActive && (
            <circle
              cx="51"
              cy="14"
              r="6.5"
              fill="#145338"
              stroke="#231B15"
              strokeWidth="1.8"
            />
          )}
        </>
      )}
    </svg>
  );
};

interface ChallengeChestConnectorProps {
  chest: BoardChallengeChestDefinition;
  evaluation: ChallengeChestEvaluation;
  disabledByReadingMode: boolean;
  /** Territory header accent color used for the traversed path highlight */
  territoryAccentHex?: string;
  /** Whether the player has already walked past this between-tiles chest */
  isTrailTraversed?: boolean;
  onSelect: (chest: BoardChallengeChestDefinition) => void;
}

/**
 * Minimalist off-track Challenge Chest node embedded directly onto the sinuous
 * trail path between two consecutive tiles (e.g., between Tile 50 and Tile 51).
 * Keeps the trail completely clean (zero horizontal banner or fixed text bar),
 * never counts as a numbered tile, and reveals details/actions strictly on click.
 */
export const ChallengeChestConnector: React.FC<ChallengeChestConnectorProps> = ({
  chest,
  evaluation,
  disabledByReadingMode,
  territoryAccentHex = '#145338',
  isTrailTraversed = false,
  onSelect,
}) => {
  const isLocked = evaluation.status === 'locked';
  const isOpened = evaluation.status === 'opened';
  const isSkipped = evaluation.status === 'skipped';
  const isInProgress = evaluation.status === 'in_progress';
  const isReady = evaluation.status === 'ready_to_open';
  const isDisabled = isLocked || disabledByReadingMode;
  const nextTileIndex = chest.afterTile + 1;

  const statusText = isLocked
    ? `bloqueado até alcançar a Casa ${chest.afterTile}`
    : isOpened
    ? `aberto, +${chest.rewardCoins} moedas creditadas`
    : isReady
    ? `pronto para abrir, +${chest.rewardCoins} moedas`
    : isInProgress
    ? `desafio ativo de +${chest.minSessionMinutes} min`
    : isSkipped
    ? `pulado (opcional), toque para reabrir`
    : `disponível, desafio opcional de +${chest.minSessionMinutes} min para +${chest.rewardCoins} moedas`;

  // Sinuous path connecting the end of segment S (x=226 at top edge) through the
  // chest center (x=208, y=38 -> 57.8%) down to segment S+1 start (x=180 -> 50%).
  const bridgePathD = 'M 226.0 0.0 C 226.0 20.0, 208.0 20.0, 208.0 38.0 C 208.0 56.0, 180.0 56.0, 180.0 76.0';

  return (
    <div
      data-testid={`challenge-chest-connector-${chest.id}`}
      data-chest-placement="between-tiles"
      data-chest-between-tiles={`${chest.afterTile}-${nextTileIndex}`}
      className="relative w-full h-[76px] overflow-visible select-none bg-transparent dark:bg-[#181F1B]"
    >
      {/* Seamless continuation of the sinuous trail between Tile N and Tile N+1 */}
      <svg
        viewBox="0 0 360 76"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <path
          d={bridgePathD}
          fill="none"
          stroke="#231B15"
          strokeWidth="20"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.12"
        />
        <path
          d={bridgePathD}
          fill="none"
          stroke="#F2EBD9"
          className="dark:stroke-[#232D27]"
          strokeWidth="14"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={bridgePathD}
          fill="none"
          stroke="#231B15"
          strokeWidth="2.4"
          strokeDasharray="5 7"
          strokeLinecap="round"
          opacity="0.52"
        />

        {isTrailTraversed && (
          <>
            <path
              d={bridgePathD}
              fill="none"
              stroke="#F5CE52"
              strokeWidth="14"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.88"
            />
            <path
              d={bridgePathD}
              fill="none"
              stroke={territoryAccentHex}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={bridgePathD}
              fill="none"
              stroke="#231B15"
              strokeWidth="1.6"
              strokeDasharray="4 8"
              strokeLinecap="round"
              opacity="0.25"
            />
          </>
        )}
      </svg>

      {/* Minimalist tactile chest button nestled directly on the path (zero text bar) */}
      <button
        type="button"
        data-testid={`challenge-chest-${chest.id}`}
        data-chest-placement="between-tiles"
        data-chest-between-tiles={`${chest.afterTile}-${nextTileIndex}`}
        data-chest-status={evaluation.status}
        data-chest-after-tile={chest.afterTile}
        disabled={isDisabled}
        onClick={() => {
          if (isDisabled) return;
          onSelect(chest);
        }}
        title={
          isLocked
            ? `${chest.name} · libera na Casa ${chest.afterTile}`
            : `${chest.name} · toque para ver desafio (+${chest.minSessionMinutes} min)`
        }
        aria-label={`${chest.name} entre Casa ${chest.afterTile} e Casa ${nextTileIndex} (${statusText}; opcional, não conta como casa)`}
        style={{ left: '57.8%', top: '50%' }}
        className={`absolute -translate-x-1/2 -translate-y-1/2 z-10 w-[56px] h-[52px] rounded-2xl flex items-center justify-center transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] ${
          isLocked
            ? 'opacity-75 cursor-not-allowed'
            : isOpened
            ? 'cursor-pointer hover:scale-105 active:scale-95'
            : isInProgress || isReady
            ? 'cursor-pointer hover:scale-110 active:scale-95'
            : isSkipped
            ? 'opacity-85 hover:opacity-100 cursor-pointer hover:scale-105 active:scale-95'
            : 'cursor-pointer hover:scale-110 active:scale-95'
        }`}
      >
        {/* Subtle circular halo behind the chest only when interactive/active (never a card or text banner) */}
        {!isLocked && !isOpened && (
          <span
            aria-hidden="true"
            className={`absolute inset-1 rounded-full pointer-events-none ${
              isInProgress || isReady
                ? 'bg-[#F5CE52]/45 ring-2 ring-[#145338] shadow-[0_2px_0_#231B15] dark:shadow-[0_2px_0_#080B09]'
                : isSkipped
                ? 'bg-[#FAF5E8]/60 ring-1 ring-[#231B15]/30 dark:bg-[#1B221E]/60'
                : 'bg-[#F5CE52]/35 ring-2 ring-[#F5CE52]/90 shadow-[0_2px_0_rgba(35,27,21,0.35)]'
            }`}
          />
        )}

        <ChallengeChestArtwork
          status={evaluation.status}
          className="relative z-10 w-[50px] h-[44px] drop-shadow-[0_2px_0_rgba(35,27,21,0.32)]"
        />

        {isLocked && (
          <span
            aria-hidden="true"
            className="absolute bottom-0.5 right-0.5 z-20 w-4 h-4 rounded-full border-[1.5px] border-[#231B15] bg-[#F2EBD9] text-[#5C4C40] flex items-center justify-center dark:border-[#64766B] dark:bg-[#212A25] dark:text-[#C9C0AE]"
          >
            <Lock className="w-2.5 h-2.5" />
          </span>
        )}
      </button>
    </div>
  );
};

interface ChallengeChestModalProps {
  chest: BoardChallengeChestDefinition | null;
  evaluation: ChallengeChestEvaluation | null;
  onClose: () => void;
  onAcceptAndRead: (chestId: string) => void;
  onSkip: (chestId: string) => void;
  onClaimOpen: (chestId: string) => void;
  onStartReading: () => void;
}

export const ChallengeChestModal: React.FC<ChallengeChestModalProps> = ({
  chest,
  evaluation,
  onClose,
  onAcceptAndRead,
  onSkip,
  onClaimOpen,
  onStartReading,
}) => {
  useEffect(() => {
    if (!chest) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chest, onClose]);

  if (!chest || !evaluation) return null;

  const isOpened = evaluation.status === 'opened';
  const isInProgress = evaluation.status === 'in_progress';
  const isReady = evaluation.status === 'ready_to_open';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#231B15]/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="challenge-chest-modal-title"
      data-testid="challenge-chest-modal"
      data-chest-id={chest.id}
      data-chest-status={evaluation.status}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border-t-[3px] sm:border-[3px] border-[#231B15] bg-[#FAF5E8] shadow-[0_8px_0_#231B15] overflow-hidden dark:border-[#64766B] dark:bg-[#1B221E] dark:shadow-[0_8px_0_#080B09]">
        {/* Editorial Header */}
        <div className="px-5 py-3.5 bg-[#145338] text-[#FAF5E8] border-b-2 border-[#231B15] flex items-center justify-between gap-3 dark:border-[#64766B]">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#F5CE52] tracking-wide">
              Baú de Desafio · Entre Casa {chest.afterTile} e Casa{' '}
              {chest.afterTile + 1} · Fora das 160 casas
            </p>
            <h3
              id="challenge-chest-modal-title"
              className="font-display text-lg font-bold leading-snug truncate"
            >
              {chest.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar baú de desafio"
            className="w-9 h-9 rounded-xl border-2 border-[#FAF5E8]/35 bg-[#FAF5E8]/10 hover:bg-[#FAF5E8]/20 text-[#FAF5E8] flex items-center justify-center shrink-0 cursor-pointer dark:bg-[#1B221E]/10 dark:hover:bg-[#2B3630]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Artwork & Location */}
          <div className="flex items-center gap-3.5">
            <div className="w-16 h-16 rounded-2xl border-2 border-[#231B15] bg-[#F2EBD9] flex items-center justify-center shrink-0 shadow-[0_3px_0_#231B15] dark:border-[#64766B] dark:bg-[#212A25] dark:shadow-[0_3px_0_#080B09]">
              <ChallengeChestArtwork status={evaluation.status} className="w-14 h-12" />
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-bold text-[#5C4C40] dark:text-[#C9C0AE]">
                {chest.subtitle}
              </p>
              <p className="text-[11px] text-[#5C4C40] leading-snug dark:text-[#C9C0AE]">
                Liberado após alcançar a <strong>Casa {chest.afterTile}</strong>. Este baú é 100% opcional e não conta como casa da trilha.
              </p>
            </div>
          </div>

          {/* Challenge Spec Card */}
          <div className="rounded-xl border-2 border-[#231B15] bg-[#F2EBD9] p-3.5 space-y-2.5 dark:border-[#64766B] dark:bg-[#212A25]">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#231B15] inline-flex items-center gap-1.5 dark:text-[#F5EFE1]">
                <Clock className="w-4 h-4 text-[#145338] shrink-0 dark:text-[#62D39A]" />
                <span>Desafio de leitura</span>
              </span>
              <span className="font-mono font-extrabold text-[#145338] tabular-nums dark:text-[#62D39A]">
                +{chest.minSessionMinutes} min
              </span>
            </div>
            <p className="text-xs text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
              Conclua 1 sessão válida de leitura com pelo menos{' '}
              <strong className="text-[#231B15] dark:text-[#F5EFE1]">
                {chest.minSessionMinutes} minutos
              </strong>{' '}
              (Roleta ou Leitura Livre, fora do Modo Demo) para abrir o baú.
            </p>
            <div className="pt-2 border-t border-[#231B15]/15 flex items-center justify-between gap-2 text-xs dark:border-[#8FA396]/25">
              <span className="font-bold text-[#231B15] inline-flex items-center gap-1.5 dark:text-[#F5EFE1]">
                <Sparkles className="w-4 h-4 text-[#B47608] shrink-0 dark:text-[#F7D463]" />
                <span>Recompensa extra</span>
              </span>
              <span className="px-2.5 py-0.5 rounded-lg border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] font-mono font-extrabold inline-flex items-center gap-1 tabular-nums dark:border-[#231B15]">
                <CoinIcon className="w-3.5 h-3.5" />
                <span>+{chest.rewardCoins} moedas</span>
              </span>
            </div>
          </div>

          {/* Contextual State Feedback & Actions */}
          {isOpened ? (
            <div className="space-y-3">
              <div className="rounded-xl border-2 border-[#145338] bg-[#EFF7F1] px-3.5 py-2.5 text-xs font-semibold text-[#145338] flex items-center gap-2 dark:border-[#62D39A] dark:text-[#62D39A]">
                <Check className="w-4 h-4 shrink-0" strokeWidth={3} />
                <span>
                  Baú já aberto! Suas +{chest.rewardCoins} moedas extras foram creditadas uma única vez.
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full board-button bg-[#F2EBD9] text-[#231B15] min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer dark:bg-[#212A25] dark:text-[#F5EFE1]"
              >
                Fechar
              </button>
            </div>
          ) : isReady ? (
            <div className="space-y-2.5">
              <p className="text-xs font-bold text-[#145338] dark:text-[#62D39A]">
                Desafio cumprido! Seu baú está pronto para ser aberto.
              </p>
              <button
                type="button"
                data-testid="challenge-chest-claim-btn"
                onClick={() => onClaimOpen(chest.id)}
                className="w-full board-button bg-[#F5CE52] text-[#231B15] min-h-[46px] px-4 py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer tabular-nums"
              >
                <CoinIcon className="w-4 h-4" />
                <span>Abrir Baú (+{chest.rewardCoins} moedas)</span>
              </button>
            </div>
          ) : isInProgress ? (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#145338] dark:text-[#62D39A]">
                Desafio em andamento! Assim que você concluir uma sessão válida de +{chest.minSessionMinutes} min, o baú abrirá automaticamente e creditará +{chest.rewardCoins} moedas extras.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="challenge-chest-start-reading-btn"
                  onClick={onStartReading}
                  className="board-button bg-[#145338] text-[#FAF5E8] min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Timer className="w-4 h-4 text-[#F5CE52]" />
                  <span>Ler agora (+{chest.minSessionMinutes} min)</span>
                </button>
                <button
                  type="button"
                  data-testid="challenge-chest-skip-btn"
                  onClick={() => onSkip(chest.id)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border-2 border-[#231B15] bg-[#F2EBD9] text-[#231B15] hover:bg-[#E7DCC4] text-xs font-bold cursor-pointer dark:border-[#64766B] dark:bg-[#212A25] dark:text-[#F5EFE1]"
                >
                  Pular por agora
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                data-testid="challenge-chest-accept-btn"
                onClick={() => onAcceptAndRead(chest.id)}
                className="w-full board-button bg-[#145338] text-[#FAF5E8] min-h-[46px] px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Timer className="w-4 h-4 text-[#F5CE52]" />
                <span>
                  Aceitar desafio e ler (+{chest.minSessionMinutes} min)
                </span>
              </button>
              <button
                type="button"
                data-testid="challenge-chest-skip-btn"
                onClick={() => onSkip(chest.id)}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl border-2 border-[#231B15]/40 bg-[#F2EBD9] text-[#5C4C40] hover:text-[#231B15] hover:border-[#231B15] text-xs font-bold cursor-pointer transition-colors dark:border-[#8FA396]/50 dark:bg-[#212A25] dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
              >
                Pular (opcional) · continuar na trilha
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
