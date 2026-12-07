import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  BookMarked,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  Crown,
  Flame,
  HandHeart,
  Heart,
  Loader2,
  PauseCircle,
  Shield,
  Star,
  UserMinus,
  X,
} from 'lucide-react';
import { PawnAvatar } from '@/src/components/IllustratedIcons';
import { getPlayerPawnColor } from '@/src/components/pawnVisuals';
import { BookCoverArtwork } from '@/src/components/library/BookCoverArtwork';
import { formatPulseMinutes } from '@/src/components/club/clubPulseHelpers';
import { getMemberSharedBooks } from '@/src/firebase/clubSharedBooksHelpers';
import type { ClubMemberChallengeContributionStatus } from '@/src/components/club/clubChallengeHelpers';
import type {
  ClubBookReactionSummary,
  ClubBookReactionType,
  ClubMember,
  ClubSharedBook,
} from '@/src/types/club';
import type { BookStatus } from '@/src/types/game';

interface ClubMemberShelfModalProps {
  member: ClubMember;
  isCurrentUser: boolean;
  sharedBooks: ClubSharedBook[];
  bookReactionsByBookId: Record<string, ClubBookReactionSummary>;
  reactingBookKey?: string | null;
  onToggleBookReaction?: (
    book: ClubSharedBook,
    reactionType: ClubBookReactionType
  ) => Promise<void>;
  weeklyMinutes: number;
  streakDays: number;
  tileLabel?: string | null;
  tileIndex?: number | null;
  onLocateExplorerOnBoard?: (tileIndex: number) => void;
  contributionStatus?: ClubMemberChallengeContributionStatus;
  wasNudgedToday?: boolean;
  isSendingNudge?: boolean;
  onSendClubNudge?: (targetUid: string, targetNickname: string) => Promise<void>;
  canRemoveMember?: boolean;
  onRemoveMember?: (member: ClubMember) => void;
  onNavigateToLibrary?: () => void;
  onClose: () => void;
}

const STATUS_BADGE: Record<
  BookStatus,
  { label: string; className: string; icon: React.FC<{ className?: string }> }
> = {
  reading: {
    label: 'Lendo',
    className:
      'bg-[#EAF5EE] text-[#145338] border-[#145338]/35 dark:bg-[#163326] dark:text-[#62D39A] dark:border-[#62D39A]/45',
    icon: BookOpen,
  },
  completed: {
    label: 'Concluído',
    className:
      'bg-[#FFFBEB] text-[#92400E] border-[#D9910F]/45 dark:bg-[#312814] dark:text-[#F7D463] dark:border-[#F7D463]/45',
    icon: CheckCircle2,
  },
  want_to_read: {
    label: 'Quero ler',
    className:
      'bg-[#EFF6FF] text-[#1D4ED8] border-[#1D4ED8]/30 dark:bg-[#182942] dark:text-[#82B7FF] dark:border-[#82B7FF]/45',
    icon: Clock,
  },
  paused: {
    label: 'Pausado',
    className:
      'bg-[#F2EBD9] text-[#5C4C40] border-[#231B15]/25 dark:bg-[#2B3630] dark:text-[#C9C0AE] dark:border-[#8FA396]/35',
    icon: PauseCircle,
  },
};

export const ClubMemberShelfModal: React.FC<ClubMemberShelfModalProps> = ({
  member,
  isCurrentUser,
  sharedBooks,
  bookReactionsByBookId,
  reactingBookKey,
  onToggleBookReaction,
  weeklyMinutes,
  streakDays,
  tileLabel,
  tileIndex,
  onLocateExplorerOnBoard,
  contributionStatus,
  wasNudgedToday = false,
  isSendingNudge = false,
  onSendClubNudge,
  canRemoveMember = false,
  onRemoveMember,
  onNavigateToLibrary,
  onClose,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | BookStatus>('all');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const memberBooks = useMemo(
    () => getMemberSharedBooks(sharedBooks, member.uid),
    [sharedBooks, member.uid]
  );

  const filteredBooks = useMemo(() => {
    if (statusFilter === 'all') return memberBooks;
    return memberBooks.filter((b) => b.status === statusFilter);
  }, [memberBooks, statusFilter]);

  const counts = useMemo(() => {
    let reading = 0;
    let completed = 0;
    let wantToRead = 0;
    for (const book of memberBooks) {
      if (book.status === 'reading') reading += 1;
      else if (book.status === 'completed') completed += 1;
      else if (book.status === 'want_to_read') wantToRead += 1;
    }
    return { reading, completed, wantToRead };
  }, [memberBooks]);

  const canSendNudge =
    !isCurrentUser &&
    Boolean(onSendClubNudge) &&
    Boolean(contributionStatus?.canReceiveNudge);

  const alreadyContributed =
    !isCurrentUser &&
    Boolean(contributionStatus?.hasContributedToActiveChallenge);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#231B15]/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Estante compartilhada de ${member.nickname}`}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl border-2 border-[#231B15] bg-[#FAF5E8] text-[#231B15] shadow-[0_10px_0_#231B15] overflow-hidden dark:border-[#64766B] dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:shadow-[0_10px_0_#080B09]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 bg-[#F2EBD9] border-b-2 border-[#231B15]/20 space-y-3 shrink-0 dark:bg-[#212A25] dark:border-[#8FA396]/25">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <PawnAvatar
                pawnId={member.pawnId}
                size="md"
                isCurrentUser={isCurrentUser}
                outlineColor={
                  getPlayerPawnColor(member.uid, isCurrentUser).contourHex
                }
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#231B15] truncate dark:text-[#F5EFE1]">
                    {member.nickname}
                    {isCurrentUser ? ' (Você)' : ''}
                  </h2>
                  {member.role === 'founder' && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-[#D9910F]/60 bg-[#FFFBEB] text-[10px] font-extrabold text-[#92400E] dark:text-[#F7D463]">
                      <Crown className="w-3 h-3" aria-hidden="true" />
                      Fundador
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-[#5C4C40] mt-0.5 tabular-nums dark:text-[#C9C0AE]">
                  <span className="text-[#145338] font-bold dark:text-[#62D39A]">
                    {formatPulseMinutes(weeklyMinutes)}/sem
                  </span>
                  {streakDays > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-0.5 text-[#D63B27] font-extrabold dark:text-[#FF8A7A]">
                        <Flame
                          className="w-3.5 h-3.5 fill-[#F5CE52] text-[#D63B27] dark:text-[#FF8A7A]"
                          aria-hidden="true"
                        />
                        {streakDays}d
                      </span>
                    </>
                  )}
                  {tileLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{tileLabel}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar estante do membro"
              className="w-9 h-9 rounded-xl border-2 border-[#231B15]/30 bg-[#FAF5E8] hover:bg-[#F5CE52] hover:border-[#231B15] flex items-center justify-center shrink-0 cursor-pointer transition-colors dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
            >
              <X className="w-4 h-4 text-[#231B15] dark:text-[#F5EFE1]" aria-hidden="true" />
            </button>
          </div>

          {/* Quick Profile Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {tileIndex !== null &&
              tileIndex !== undefined &&
              onLocateExplorerOnBoard && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLocateExplorerOnBoard(tileIndex);
                  }}
                  className="min-h-[34px] px-3 py-1 rounded-xl border-2 border-[#231B15]/35 bg-[#FAF5E8] hover:bg-[#F5CE52] hover:border-[#231B15] text-[#145338] hover:text-[#231B15] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:text-[#62D39A] dark:hover:text-[#F5EFE1]"
                >
                  <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Ver na trilha</span>
                </button>
              )}

            {canSendNudge && onSendClubNudge && (
              <button
                type="button"
                disabled={wasNudgedToday || isSendingNudge}
                onClick={() => void onSendClubNudge(member.uid, member.nickname)}
                className={`min-h-[34px] px-3 py-1 rounded-xl border-2 text-[11px] font-extrabold inline-flex items-center gap-1.5 transition-all ${
                  wasNudgedToday
                    ? 'border-[#145338]/40 bg-[#EAF5EE] text-[#145338] cursor-default dark:border-[#62D39A]/40 dark:bg-[#163326] dark:text-[#62D39A]'
                    : 'border-[#231B15] bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] shadow-[0_2px_0_#231B15] cursor-pointer disabled:opacity-60 dark:border-[#231B15] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:shadow-[0_2px_0_#080B09]'
                }`}
              >
                {isSendingNudge ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Enviando...</span>
                  </>
                ) : wasNudgedToday ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Toque enviado</span>
                  </>
                ) : (
                  <>
                    <HandHeart className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Dar toque</span>
                  </>
                )}
              </button>
            )}

            {alreadyContributed && (
              <span className="min-h-[30px] px-2.5 py-1 rounded-xl border border-[#145338]/35 bg-[#EAF5EE] text-[#145338] text-[11px] font-extrabold inline-flex items-center gap-1 dark:border-[#62D39A]/35 dark:bg-[#163326] dark:text-[#62D39A]">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Já contribuiu no desafio</span>
              </span>
            )}

            {canRemoveMember && !isCurrentUser && onRemoveMember && (
              <button
                type="button"
                aria-label={`Remover ${member.nickname} do clube`}
                onClick={() => onRemoveMember(member)}
                className="min-h-[34px] px-3 py-1 rounded-xl border-2 border-[#D63B27]/40 bg-[#FEF2F2] hover:bg-[#FEE2E2] hover:border-[#D63B27] text-[#991B1B] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors dark:bg-[#381B1B]"
              >
                <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Remover</span>
              </button>
            )}
          </div>
        </div>

        {/* Shared Shelf Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookMarked className="w-4 h-4 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
              <h3 className="font-display text-sm sm:text-base font-bold text-[#231B15] dark:text-[#F5EFE1]">
                Estante compartilhada ({memberBooks.length})
              </h3>
            </div>
            {isCurrentUser && onNavigateToLibrary && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateToLibrary();
                }}
                className="text-xs font-extrabold text-[#145338] underline underline-offset-2 hover:text-[#231B15] cursor-pointer dark:text-[#62D39A] dark:hover:text-[#F5EFE1]"
              >
                Gerenciar minha estante
              </button>
            )}
          </div>

          {memberBooks.length > 0 && (
            <div
              role="group"
              aria-label="Filtrar estante compartilhada do membro"
              className="flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: 'all', label: `Todos (${memberBooks.length})` },
                  ...(counts.reading > 0
                    ? [{ id: 'reading' as const, label: `Lendo (${counts.reading})` }]
                    : []),
                  ...(counts.completed > 0
                    ? [
                        {
                          id: 'completed' as const,
                          label: `Concluídos (${counts.completed})`,
                        },
                      ]
                    : []),
                  ...(counts.wantToRead > 0
                    ? [
                        {
                          id: 'want_to_read' as const,
                          label: `Quero ler (${counts.wantToRead})`,
                        },
                      ]
                    : []),
                ] as Array<{ id: 'all' | BookStatus; label: string }>
              ).map((chip) => {
                const active = statusFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStatusFilter(chip.id)}
                    className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-extrabold transition-colors cursor-pointer ${
                      active
                        ? 'border-[#231B15] bg-[#145338] text-[#FAF5E8] dark:border-[#64766B]'
                        : 'border-[#231B15]/20 bg-[#F2EBD9] text-[#231B15] hover:bg-[#F5CE52]/35 dark:border-[#8FA396]/25 dark:bg-[#212A25] dark:text-[#F5EFE1]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          )}

          {memberBooks.length === 0 ? (
            <div className="p-5 rounded-2xl border-2 border-dashed border-[#231B15]/25 bg-[#F2EBD9]/65 text-center space-y-2 dark:border-[#8FA396]/35 dark:bg-[#212A25]/65">
              <div className="w-10 h-10 mx-auto rounded-xl border-2 border-[#231B15]/25 bg-[#FAF5E8] flex items-center justify-center text-[#5C4C40] dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#C9C0AE]">
                <BookMarked className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="font-display text-sm font-bold text-[#231B15] dark:text-[#F5EFE1]">
                {isCurrentUser
                  ? 'Você ainda não compartilhou livros neste clube'
                  : `${member.nickname} ainda não compartilhou livros`}
              </p>
              <p className="text-xs font-medium text-[#5C4C40] max-w-xs mx-auto leading-relaxed dark:text-[#C9C0AE]">
                O compartilhamento de livros é individual e opt-in: apenas os
                títulos marcados manualmente na Estante aparecem para amigos e
                clubes.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {filteredBooks.map((book) => {
                const badge = STATUS_BADGE[book.status];
                const StatusIcon = badge.icon;
                const summary = bookReactionsByBookId[book.id];
                const loveCount = summary?.loveCount ?? 0;
                const wantCount = summary?.wantCount ?? 0;
                const loved = Boolean(summary?.currentUserLoved);
                const wanted = Boolean(summary?.currentUserWanted);
                const loveBusy = reactingBookKey === `${book.id}:love`;
                const wantBusy = reactingBookKey === `${book.id}:want`;

                return (
                  <li
                    key={book.id}
                    className="p-3 rounded-2xl border-2 border-[#231B15]/20 bg-[#F2EBD9]/65 space-y-2.5 dark:border-[#8FA396]/25 dark:bg-[#212A25]/65"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-14 shrink-0">
                        <BookCoverArtwork
                          book={{
                            id: book.sourceBookId,
                            title: book.title,
                            author: book.author,
                            genre: book.genre,
                            format: book.format,
                            status: book.status,
                            currentPage: book.currentPage,
                            totalPages: book.totalPages,
                            completionRewardClaimed: book.status === 'completed',
                            coverUrl: book.coverUrl,
                            rating: book.rating,
                          }}
                          size="sm"
                          showStatusRibbon={false}
                          showRatingBadge={false}
                          showProgressEdge={false}
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="text-sm font-extrabold text-[#231B15] leading-snug line-clamp-2 dark:text-[#F5EFE1]">
                              {book.title}
                            </h4>
                            <p className="text-xs font-semibold text-[#5C4C40] truncate dark:text-[#C9C0AE]">
                              {book.author || 'Autor desconhecido'}
                            </p>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-extrabold shrink-0 ${badge.className}`}
                          >
                            <StatusIcon className="w-3 h-3" aria-hidden="true" />
                            <span>{badge.label}</span>
                          </span>
                        </div>

                        {/* Compact progress bar */}
                        <div className="space-y-1 pt-0.5">
                          <div className="flex items-center justify-between text-[11px] font-bold text-[#3F3229] tabular-nums dark:text-[#C9C0AE]">
                            <span>
                              {book.currentPage}/{book.totalPages} pág.
                            </span>
                            <span>{book.progressPercent}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[#231B15]/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#145338]"
                              style={{ width: `${Math.max(4, book.progressPercent)}%` }}
                            />
                          </div>
                        </div>

                        {book.rating !== null && (
                          <div
                            className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-[#92400E] dark:text-[#F7D463]"
                            aria-label={`Avaliação ${book.rating} de 5`}
                          >
                            <Star
                              className="w-3 h-3 fill-[#F5CE52] text-[#B45309] dark:text-[#F7D463]"
                              aria-hidden="true"
                            />
                            <span>{book.rating}/5</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Lightweight Reactions Row ("Amei" / "Quero!") */}
                    {!isCurrentUser && onToggleBookReaction ? (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#231B15]/10 dark:border-[#8FA396]/25">
                        <button
                          type="button"
                          aria-pressed={loved}
                          disabled={loveBusy || wantBusy}
                          onClick={() => void onToggleBookReaction(book, 'love')}
                          className={`min-h-[32px] px-2.5 py-1 rounded-lg border-2 text-[11px] font-extrabold inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60 ${
                            loved
                              ? 'border-[#231B15] bg-[#FEE2E2] text-[#B91C1C] shadow-[0_1.5px_0_#231B15] dark:border-[#64766B] dark:bg-[#381B1B] dark:text-[#FF8A7A]'
                              : 'border-[#231B15]/25 bg-[#FAF5E8] text-[#231B15] hover:border-[#231B15] hover:bg-[#FEE2E2]/60 dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]'
                          }`}
                        >
                          {loveBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Heart
                              className={`w-3.5 h-3.5 ${
                                loved ? 'fill-[#DC2626] text-[#DC2626] dark:text-[#FF8A7A]' : 'text-[#B91C1C] dark:text-[#FF8A7A]'
                              }`}
                              aria-hidden="true"
                            />
                          )}
                          <span>Amei</span>
                          {loveCount > 0 && (
                            <span className="font-mono text-[10.5px] tabular-nums">
                              {loveCount}
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          aria-pressed={wanted}
                          disabled={loveBusy || wantBusy}
                          onClick={() => void onToggleBookReaction(book, 'want')}
                          className={`min-h-[32px] px-2.5 py-1 rounded-lg border-2 text-[11px] font-extrabold inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60 ${
                            wanted
                              ? 'border-[#231B15] bg-[#F5CE52] text-[#231B15] shadow-[0_1.5px_0_#231B15] dark:border-[#231B15]'
                              : 'border-[#231B15]/25 bg-[#FAF5E8] text-[#231B15] hover:border-[#231B15] hover:bg-[#F5CE52]/35 dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]'
                          }`}
                        >
                          {wantBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <BookmarkPlus
                              className="w-3.5 h-3.5 text-[#145338] dark:text-[#62D39A]"
                              aria-hidden="true"
                            />
                          )}
                          <span>Quero!</span>
                          {wantCount > 0 && (
                            <span className="font-mono text-[10.5px] tabular-nums">
                              {wantCount}
                            </span>
                          )}
                        </button>
                      </div>
                    ) : loveCount > 0 || wantCount > 0 ? (
                      <div
                        data-testid={`club-member-book-reactions-${book.sourceBookId}`}
                        className="space-y-1.5 pt-2 border-t border-[#231B15]/10 text-[11px] font-bold text-[#5C4C40] dark:border-[#8FA396]/25 dark:text-[#C9C0AE]"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          {loveCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FEE2E2]/80 text-[#B91C1C] dark:text-[#FF8A7A]">
                              <Heart className="w-3 h-3 fill-[#DC2626] text-[#DC2626] dark:text-[#FF8A7A]" aria-hidden="true" />
                              <span>{loveCount} Amei</span>
                            </span>
                          )}
                          {wantCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#F5CE52]/45 text-[#231B15] dark:text-[#F5EFE1]">
                              <BookmarkPlus className="w-3 h-3 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                              <span>{wantCount} Quero!</span>
                            </span>
                          )}
                        </div>
                        {summary && (summary.loveReactors.length > 0 || summary.wantReactors.length > 0) && (
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-medium text-[#5C4C40] dark:text-[#C9C0AE]">
                            {summary.loveReactors.length > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <span className="font-bold text-[#B91C1C] dark:text-[#FF8A7A]">Amei:</span>
                                <span>
                                  {summary.loveReactors.map((r) => r.nickname).join(', ')}
                                </span>
                              </span>
                            )}
                            {summary.wantReactors.length > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <span className="font-bold text-[#145338] dark:text-[#62D39A]">Quero!:</span>
                                <span>
                                  {summary.wantReactors.map((r) => r.nickname).join(', ')}
                                </span>
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}

          <p className="text-[11px] font-medium text-[#5C4C40] flex items-center gap-1.5 pt-1 dark:text-[#C9C0AE]">
            <Shield className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]" aria-hidden="true" />
            <span>
              Apenas livros marcados individualmente na Estante para amigos e
              clubes ficam visíveis aqui.
            </span>
          </p>
        </div>
      </div>
    </div>
  );
};
