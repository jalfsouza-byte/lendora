import React, { useRef, useState } from 'react';
import { Star, X } from 'lucide-react';
import type { BookRating } from '@/src/types/game';

interface BookStarRatingProps {
  value: BookRating | null;
  onChange: (next: BookRating | null) => void;
  disabled?: boolean;
  compact?: boolean;
  label?: string;
}

const STAR_VALUES: BookRating[] = [1, 2, 3, 4, 5];

export const BookStarRating: React.FC<BookStarRatingProps> = ({
  value,
  onChange,
  disabled = false,
  compact = false,
  label = 'Avaliação pessoal do livro',
}) => {
  const [hovered, setHovered] = useState<BookRating | null>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeDisplay = hovered ?? value ?? 0;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (disabled) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      const nextIndex = Math.min(STAR_VALUES.length - 1, index + 1);
      buttonRefs.current[nextIndex]?.focus();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      const prevIndex = Math.max(0, index - 1);
      buttonRefs.current[prevIndex]?.focus();
    } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
      e.preventDefault();
      onChange(null);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label={label}
          className="inline-flex items-center gap-1"
          onMouseLeave={() => setHovered(null)}
        >
          {STAR_VALUES.map((star, idx) => {
            const filled = star <= activeDisplay;
            const isSelected = value === star;
            return (
              <button
                key={star}
                ref={(el) => {
                  buttonRefs.current[idx] = el;
                }}
                type="button"
                disabled={disabled}
                aria-pressed={isSelected}
                aria-label={
                  isSelected
                    ? `Remover avaliação de ${star} ${star === 1 ? 'estrela' : 'estrelas'}`
                    : `Avaliar com ${star} ${star === 1 ? 'estrela' : 'estrelas'}`
                }
                onMouseEnter={() => !disabled && setHovered(star)}
                onFocus={() => !disabled && setHovered(null)}
                onKeyDown={(e) => handleKeyDown(e, idx)}
                onClick={() => {
                  if (disabled) return;
                  onChange(isSelected ? null : star);
                }}
                className={`${
                  compact ? 'min-w-[38px] min-h-[38px]' : 'min-w-[42px] min-h-[42px]'
                } rounded-lg border-2 flex items-center justify-center transition-transform duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d63628] disabled:opacity-50 disabled:cursor-not-allowed ${
                  filled
                    ? 'bg-[#fff4cc] border-[#231915] text-[#d98a00] hover:-translate-y-0.5 dark:bg-[#312814] dark:border-[#64766B]'
                    : 'bg-[#fdf9ef] border-[#231915]/30 text-[#8b735f] hover:border-[#231915] hover:text-[#d98a00] dark:bg-[#1E2621] dark:border-[#8FA396]/35'
                }`}
              >
                <Star
                  className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} ${
                    filled ? 'fill-[#e5a00d] text-[#231915] dark:text-[#F5EFE1]' : 'text-current'
                  }`}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>

        {value !== null && !disabled && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="min-h-[38px] px-2.5 py-1 rounded-lg border border-[#231915]/35 bg-[#fdf9ef] hover:bg-[#ebdcb9] text-xs font-bold text-[#554238] hover:text-[#231915] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d63628] dark:border-[#8FA396]/35 dark:bg-[#1E2621] dark:hover:bg-[#324038] dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Limpar</span>
          </button>
        )}
      </div>

      <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
        {value !== null ? (
          <>
            <strong className="text-[#231915] tabular-nums dark:text-[#F5EFE1]">{value} de 5 estrelas</strong>
            <span aria-hidden="true"> · </span>
            <span>Registro pessoal (não gera casas ou troféus)</span>
          </>
        ) : (
          <span>Sem avaliação ainda · Registro puramente pessoal</span>
        )}
      </p>
    </div>
  );
};
