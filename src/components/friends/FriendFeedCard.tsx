import React, { useState } from 'react';
import { BookOpen, Heart, MapPin } from 'lucide-react';
import type { BookStatus, PawnId } from '@/src/types/game';
import { PawnAvatar } from '@/src/components/IllustratedIcons';

export type FriendFeedEventKind = 'trail' | 'book' | 'connection' | 'invite';

export interface FriendFeedReactor {
  uid: string;
  nickname: string;
  pawnId: PawnId;
  colorHex?: string | null;
}

export interface FriendFeedEvent {
  id: string;
  kind: FriendFeedEventKind;
  actorUid: string;
  actorNickname: string;
  actorPawnId: PawnId;
  headline: string;
  detail?: string;
  timestamp: string;
  tileIndex?: number;
  canOpenShelf?: boolean;
  bookId?: string;
  bookStatus?: BookStatus;
  bookCoverUrl?: string | null;
  bookTitle?: string;
  isOwnEvent?: boolean;
  hasNewReactions?: boolean;
}

/**
 * Formats an ISO timestamp into short editorial relative time ("agora", "16 h", "1 d", etc.).
 */
export function formatRelativeFeedTime(
  iso?: string,
  nowMs: number = Date.now()
): string {
  if (!iso) return '';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '';

  const diffMs = nowMs - parsed;
  if (diffMs >= -60_000 && diffMs < 2 * 60 * 1000) {
    return 'agora';
  }
  if (diffMs >= 0 && diffMs < 60 * 60 * 1000) {
    const mins = Math.max(1, Math.floor(diffMs / 60_000));
    return `${mins} min`;
  }
  if (diffMs >= 0 && diffMs < 24 * 60 * 60 * 1000) {
    const hours = Math.max(1, Math.floor(diffMs / 3_600_000));
    return `${hours} h`;
  }
  if (diffMs >= 0 && diffMs < 7 * 24 * 60 * 60 * 1000) {
    const days = Math.max(1, Math.floor(diffMs / (24 * 3_600_000)));
    return `${days} d`;
  }
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: 'short',
    }).format(new Date(parsed));
  } catch {
    return '';
  }
}

/**
 * Formats a concise social reactors label (e.g., "Você curtiu", "Curtiu com Bruno", "Bruno curtiu").
 */
export function formatFeedReactorsLabel(
  reactors: FriendFeedReactor[],
  currentUid: string | null
): string | null {
  if (reactors.length === 0) return null;

  const hasMe = currentUid ? reactors.some((r) => r.uid === currentUid) : false;
  const others = currentUid
    ? reactors.filter((r) => r.uid !== currentUid)
    : reactors;

  if (hasMe) {
    if (others.length === 0) return 'Você curtiu';
    if (others.length === 1) return `Curtiu com ${others[0].nickname}`;
    return `Curtiu com ${others[0].nickname} e +${others.length - 1}`;
  }

  if (others.length === 1) return `${others[0].nickname} curtiu`;
  if (others.length === 2) {
    return `${others[0].nickname} e ${others[1].nickname} curtiram`;
  }
  return `${others[0].nickname}, ${others[1].nickname} e +${others.length - 2}`;
}

/**
 * Condenses a reaction target title into a crisp short label
 * (e.g. "Avançou para a Casa 1" -> "Casa 1", "Concluiu \"Duna\"" -> "Duna").
 */
export function formatShortReactionTargetTitle(rawTitle: string): string {
  const cleaned = rawTitle.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'atividade';

  const tileMatch = cleaned.match(/\bCasa\s+\d+\b/i);
  if (tileMatch) {
    return tileMatch[0].replace(/^casa/i, 'Casa');
  }

  const quotedMatch = cleaned.match(/[“"]([^”"]+)[”"]/);
  if (quotedMatch && quotedMatch[1]?.trim()) {
    return quotedMatch[1].trim();
  }

  return cleaned
    .replace(/^(?:avançou para a|está na|chegou na|concluiu|começou a ler|lendo|adicionou)\s+/i, '')
    .trim();
}

const FeedEventIllustration: React.FC<{ event: FriendFeedEvent }> = ({
  event,
}) => {
  const [coverFailed, setCoverFailed] = useState(false);

  if (event.kind === 'book' && event.bookCoverUrl && !coverFailed) {
    return (
      <div
        data-testid={`friends-feed-art-${event.kind}`}
        className="w-11 h-14 rounded-lg border-2 border-[#231B15]/25 bg-[#F2EBD9] shadow-[0_2px_0_rgba(35,27,21,0.12)] overflow-hidden shrink-0 dark:border-[#8FA396]/35 dark:bg-[#212A25]"
      >
        <img
          src={event.bookCoverUrl}
          alt={event.bookTitle ? `Capa de ${event.bookTitle}` : 'Capa do livro'}
          referrerPolicy="no-referrer"
          onError={() => setCoverFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      data-testid={`friends-feed-art-${event.kind}`}
      aria-hidden="true"
      className="w-12 h-12 rounded-xl border border-[#231B15]/18 bg-[#F2EBD9] flex items-center justify-center shrink-0 dark:border-[#8FA396]/25 dark:bg-[#212A25]"
    >
      {event.kind === 'trail' ? (
        <svg
          viewBox="0 0 48 48"
          className="w-9 h-9"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M10 36C14 29 21 29 24 23C27 17 34 17 38 11"
            stroke="#1A4D38"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="1 5.5"
          />
          <circle cx="11" cy="35" r="3.5" fill="#F2EBD9" stroke="#231B15" strokeWidth="1.8" />
          <circle cx="24" cy="23" r="3.5" fill="#1A4D38" stroke="#231B15" strokeWidth="1.8" />
          <path
            d="M36.5 8.5L38 12.2L42 12.5L38.9 15.1L39.9 19L36.5 16.9L33.1 19L34.1 15.1L31 12.5L35 12.2L36.5 8.5Z"
            fill="#F5CE52"
            stroke="#231B15"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      ) : event.kind === 'book' && event.bookStatus === 'completed' ? (
        <svg
          viewBox="0 0 48 48"
          className="w-9 h-9"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M8 14.5C13 13 19.5 14 24 17.5C28.5 14 35 13 40 14.5V35C35 33.5 28.5 34.5 24 37.5C19.5 34.5 13 33.5 8 35V14.5Z"
            fill="#FAF5E8"
            stroke="#231B15"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M24 17.5V37.5" stroke="#231B15" strokeWidth="1.8" />
          <path
            d="M31 9.5L32.4 12.7L35.9 13L33.2 15.2L34 18.6L31 16.8L28 18.6L28.8 15.2L26.1 13L29.6 12.7L31 9.5Z"
            fill="#F5CE52"
            stroke="#231B15"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      ) : event.kind === 'book' ? (
        <svg
          viewBox="0 0 48 48"
          className="w-9 h-9"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect
            x="11"
            y="9"
            width="25"
            height="30"
            rx="3.5"
            fill="#1A4D38"
            stroke="#231B15"
            strokeWidth="2"
          />
          <path d="M16.5 9V39" stroke="#231B15" strokeWidth="1.8" />
          <rect
            x="21"
            y="16"
            width="10"
            height="5.5"
            rx="1.2"
            fill="#FAF5E8"
            stroke="#231B15"
            strokeWidth="1.4"
          />
          <path
            d="M28 9V17.5L30.5 15.5L33 17.5V9"
            fill="#F5CE52"
            stroke="#231B15"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      ) : event.kind === 'connection' ? (
        <svg
          viewBox="0 0 48 48"
          className="w-9 h-9"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M12 11H24V37L18 32.5L12 37V11Z"
            fill="#1A4D38"
            stroke="#231B15"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M24 14H36V38L30 33.8L24 38V14Z"
            fill="#F5CE52"
            stroke="#231B15"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <svg
          viewBox="0 0 48 48"
          className="w-9 h-9"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect
            x="8"
            y="13"
            width="32"
            height="22"
            rx="3"
            fill="#FAF5E8"
            stroke="#231B15"
            strokeWidth="2"
          />
          <path
            d="M9.5 15L24 25.5L38.5 15"
            stroke="#231B15"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="25" r="4" fill="#F5CE52" stroke="#231B15" strokeWidth="1.6" />
        </svg>
      )}
    </div>
  );
};

interface FriendFeedCardProps {
  event: FriendFeedEvent;
  currentUid: string | null;
  reactors: FriendFeedReactor[];
  likedByMe: boolean;
  onToggleLike: (event: FriendFeedEvent) => void;
  onViewFriendOnBoard: (tileIndex: number) => void;
  onOpenFriendShelf: (friendUid: string) => void;
  nowMs?: number;
}

export const FriendFeedCard: React.FC<FriendFeedCardProps> = ({
  event,
  currentUid,
  reactors,
  likedByMe,
  onToggleLike,
  onViewFriendOnBoard,
  onOpenFriendShelf,
  nowMs,
}) => {
  const relativeTime = formatRelativeFeedTime(event.timestamp, nowMs);
  const reactorsLabel = formatFeedReactorsLabel(reactors, currentUid);
  const visibleReactorAvatars = reactors.slice(0, 4);
  const isOwnEvent = Boolean(
    event.isOwnEvent || (currentUid && event.actorUid === currentUid)
  );
  const allReactorsTooltip = reactors.map((r) => r.nickname).join(', ');

  return (
    <article
      data-testid={`friends-feed-item-${event.kind}`}
      className={`rounded-2xl border-2 shadow-[0_2px_0_rgba(35,27,21,0.09)] px-3.5 sm:px-4 py-3 sm:py-3.5 space-y-2.5 ${
        isOwnEvent && event.hasNewReactions
          ? 'border-[#1A4D38]/55 bg-[#FFFDF6] dark:border-[#62D39A]/55 dark:bg-[#1E2621]'
          : 'border-[#231B15]/20 bg-[#FAF5E8] dark:border-[#8FA396]/25 dark:bg-[#1B221E]'
      }`}
    >
      {/* Cabeçalho: Avatar/mascote + Nome + Tempo relativo */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <PawnAvatar pawnId={event.actorPawnId} size="sm" isCurrentUser={isOwnEvent} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="font-display text-sm sm:text-[15px] font-bold text-[#231B15] truncate leading-tight dark:text-[#F5EFE1]">
                {isOwnEvent ? `${event.actorNickname} (você)` : event.actorNickname}
              </h3>
              {isOwnEvent && event.hasNewReactions && (
                <span className="px-1.5 py-0.5 rounded-md bg-[#F5CE52] border border-[#231B15]/30 text-[10px] font-extrabold text-[#231B15] shrink-0 dark:border-[#8FA396]/35">
                  Nova reação
                </span>
              )}
            </div>
            {relativeTime && (
              <p
                data-testid={`friends-feed-time-${event.kind}`}
                className="text-[11px] font-medium text-[#7A6A5B] leading-tight mt-0.5 tabular-nums dark:text-[#C9C0AE]"
              >
                {relativeTime}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Corpo: Frase curta da atividade à esquerda + ilustração temática discreta à direita */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-[13.5px] sm:text-sm font-semibold text-[#231B15] leading-snug dark:text-[#F5EFE1]">
            {event.headline}
          </p>
          {event.detail && (
            <p className="text-xs text-[#5C4C40] leading-snug truncate tabular-nums dark:text-[#C9C0AE]">
              {event.detail}
            </p>
          )}
        </div>

        <FeedEventIllustration event={event} />
      </div>

      {/* Rodapé: Reação compacta (♡ + contador) + mini-avatares de quem reagiu + atalho contextual */}
      <div className="pt-2 border-t border-[#231B15]/10 flex items-center justify-between gap-2 dark:border-[#8FA396]/25">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {isOwnEvent ? (
            <span
              data-testid={`friends-feed-own-likes-${event.id}`}
              className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#B83220]/35 bg-[#B83220]/10 text-[#B83220] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 dark:text-[#FF8A7A]"
              aria-label={`${reactors.length} ${reactors.length === 1 ? 'curtida recebida' : 'curtidas recebidas'}`}
            >
              <Heart className="w-3.5 h-3.5 shrink-0 fill-current" aria-hidden="true" />
              <span className="font-mono text-[11.5px] tabular-nums">
                {reactors.length}
              </span>
            </span>
          ) : (
            <button
              type="button"
              data-testid={`friends-feed-like-${event.id}`}
              aria-pressed={likedByMe}
              aria-label={
                likedByMe
                  ? `Remover curtida da atividade de ${event.actorNickname}`
                  : `Curtir atividade de ${event.actorNickname}`
              }
              onClick={() => onToggleLike(event)}
              className={`min-h-[34px] px-2.5 py-1 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] ${
                likedByMe
                  ? 'bg-[#B83220]/10 border-[#B83220]/40 text-[#B83220] dark:text-[#FF8A7A]'
                  : 'bg-[#F2EBD9]/75 border-[#231B15]/18 text-[#5C4C40] hover:border-[#231B15]/40 hover:text-[#231B15] dark:bg-[#212A25]/75 dark:border-[#8FA396]/25 dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]'
              }`}
            >
              <Heart
                className={`w-3.5 h-3.5 shrink-0 ${likedByMe ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
              <span className="font-mono text-[11.5px] tabular-nums">
                {reactors.length}
              </span>
            </button>
          )}

          {reactorsLabel ? (
            <div
              data-testid={`friends-feed-reactors-${event.id}`}
              title={allReactorsTooltip}
              className="flex items-center gap-1.5 min-w-0"
            >
              <div
                className="flex items-center -space-x-1.5 shrink-0"
                aria-hidden="true"
              >
                {visibleReactorAvatars.map((reactor) => (
                  <span
                    key={reactor.uid}
                    title={reactor.nickname}
                    className="w-6 h-6 rounded-full bg-[#F2EBD9] border border-[#231B15]/25 ring-2 ring-[#FAF5E8] inline-flex items-center justify-center overflow-hidden dark:bg-[#212A25] dark:border-[#8FA396]/35"
                  >
                    <PawnAvatar
                      pawnId={reactor.pawnId}
                      outlineColor={reactor.colorHex ?? undefined}
                      size="sm"
                      className="!w-5 !h-5"
                    />
                  </span>
                ))}
              </div>
              <span className="text-[11.5px] font-medium text-[#5C4C40] truncate dark:text-[#C9C0AE]">
                {reactorsLabel}
              </span>
            </div>
          ) : (
            <span className="text-[11.5px] text-[#7A6A5B] truncate dark:text-[#C9C0AE]">
              {isOwnEvent ? 'Sem curtidas ainda' : 'Curtir'}
            </span>
          )}
        </div>

        {event.kind === 'trail' && event.tileIndex !== undefined ? (
          <button
            type="button"
            onClick={() => onViewFriendOnBoard(event.tileIndex!)}
            className="shrink-0 min-h-[34px] px-2 text-xs font-bold text-[#1A4D38] hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] rounded-lg dark:text-[#62D39A]"
          >
            <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Ver na trilha</span>
          </button>
        ) : event.canOpenShelf && !isOwnEvent ? (
          <button
            type="button"
            onClick={() => onOpenFriendShelf(event.actorUid)}
            className="shrink-0 min-h-[34px] px-2 text-xs font-bold text-[#1A4D38] hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] rounded-lg dark:text-[#62D39A]"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Ver estante</span>
          </button>
        ) : null}
      </div>
    </article>
  );
};
