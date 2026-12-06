import React, { useEffect, useState } from 'react';
import { MAX_BOOK_GENRE_LENGTH } from '@/src/engine/gameEngine';
import {
  BOOK_CATEGORY_OPTIONS,
  DEFAULT_BOOK_CATEGORY,
  canonicalizeBookCategory,
  isPresetBookCategory,
  normalizeBookCategoryKey,
} from './bookVisuals';

const CUSTOM_CATEGORY_SENTINEL = '__custom__';

interface BookCategoryFieldProps {
  id: string;
  value: string;
  onChange: (nextValue: string) => void;
  selectClassName: string;
  inputClassName?: string;
  customPlaceholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

function getInitialSelectValue(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const canonical = canonicalizeBookCategory(trimmed, '');
  if (!canonical) return '';
  if (
    normalizeBookCategoryKey(canonical) ===
    normalizeBookCategoryKey(DEFAULT_BOOK_CATEGORY)
  ) {
    return '';
  }
  if (isPresetBookCategory(canonical)) {
    return canonical;
  }
  return CUSTOM_CATEGORY_SENTINEL;
}

export const BookCategoryField: React.FC<BookCategoryFieldProps> = ({
  id,
  value,
  onChange,
  selectClassName,
  inputClassName,
  customPlaceholder = 'Digite a categoria...',
  ariaLabel,
  disabled = false,
}) => {
  const derivedSelect = getInitialSelectValue(value);
  const [isCustomMode, setIsCustomMode] = useState(
    () => derivedSelect === CUSTOM_CATEGORY_SENTINEL
  );

  // Sync mode when parent resets or switches to a different book
  useEffect(() => {
    const nextDerived = getInitialSelectValue(value);
    if (nextDerived === CUSTOM_CATEGORY_SENTINEL) {
      setIsCustomMode(true);
    } else if (nextDerived !== '' && isPresetBookCategory(nextDerived)) {
      setIsCustomMode(false);
    } else if (value === '') {
      // Keep custom mode only if the user explicitly picked "Outra categoria..."
    }
  }, [value]);

  const currentSelectValue = isCustomMode
    ? CUSTOM_CATEGORY_SENTINEL
    : derivedSelect;

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const picked = e.target.value;
    if (picked === CUSTOM_CATEGORY_SENTINEL) {
      setIsCustomMode(true);
      if (isPresetBookCategory(value) || value === DEFAULT_BOOK_CATEGORY) {
        onChange('');
      }
      return;
    }
    setIsCustomMode(false);
    onChange(picked);
  };

  return (
    <div className="space-y-1.5">
      <select
        id={id}
        value={currentSelectValue}
        onChange={handleSelectChange}
        disabled={disabled}
        aria-label={ariaLabel}
        className={selectClassName}
      >
        <option value="">Padrão ({DEFAULT_BOOK_CATEGORY})</option>
        {BOOK_CATEGORY_OPTIONS.map((category) => (
          <option key={category} value={category}>
            {category}
          </option>
        ))}
        <option value={CUSTOM_CATEGORY_SENTINEL}>Outra categoria...</option>
      </select>

      {isCustomMode && (
        <input
          id={`${id}-custom`}
          type="text"
          maxLength={MAX_BOOK_GENRE_LENGTH}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder={customPlaceholder}
          aria-label="Categoria personalizada"
          className={inputClassName || selectClassName}
        />
      )}
    </div>
  );
};
