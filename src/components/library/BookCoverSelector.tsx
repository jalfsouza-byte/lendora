import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  MAX_BOOK_COVER_URL_LENGTH,
  type BookCoverUrlValidationResult,
} from '@/src/engine/gameEngine';
import {
  searchBookCovers,
  type BookCoverSuggestion,
} from './bookCoverSearch';

interface BookCoverSelectorProps {
  inputId: string;
  bookTitle: string;
  bookAuthor: string;
  coverUrl: string;
  coverValidation: BookCoverUrlValidationResult;
  previewImageStatus: 'idle' | 'loaded' | 'error';
  onChangeCoverUrl: (nextUrl: string) => void;
  onResetPreviewStatus?: () => void;
  disabled?: boolean;
}

const SOURCE_LABELS: Record<BookCoverSuggestion['source'], string> = {
  google_books: 'Google Books',
  open_library: 'Open Library',
};

export const BookCoverSelector: React.FC<BookCoverSelectorProps> = ({
  inputId,
  bookTitle,
  bookAuthor,
  coverUrl,
  coverValidation,
  previewImageStatus,
  onChangeCoverUrl,
  onResetPreviewStatus,
  disabled = false,
}) => {
  const [quickQuery, setQuickQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [suggestions, setSuggestions] = useState<BookCoverSuggestion[]>([]);
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, true>>({});
  const [searchNotice, setSearchNotice] = useState<{
    tone: 'info' | 'error';
    text: string;
  } | null>(null);
  const [showManualUrl, setShowManualUrl] = useState<boolean>(
    Boolean(coverUrl.trim())
  );

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const hasSearchTerm = Boolean(
    quickQuery.trim() || bookTitle.trim() || bookAuthor.trim()
  );

  const handleRunCoverSearch = async () => {
    if (disabled) return;
    if (!hasSearchTerm) {
      setSearchNotice({
        tone: 'info',
        text: 'Preencha o título acima ou digite título, autor ou ISBN no campo de busca.',
      });
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSearching(true);
    setSearchNotice(null);
    setFailedThumbIds({});

    try {
      const result = await searchBookCovers({
        query: quickQuery.trim() || undefined,
        title: bookTitle,
        author: bookAuthor,
        signal: controller.signal,
        maxResults: 6,
      });

      if (controller.signal.aborted) return;

      setSuggestions(result.suggestions);
      if (result.status === 'network_error') {
        setSearchNotice({
          tone: 'error',
          text:
            result.message ||
            'Não foi possível buscar capas agora. Você pode colar uma URL HTTPS manualmente.',
        });
        setShowManualUrl(true);
      } else if (result.status === 'empty') {
        setSearchNotice({
          tone: 'info',
          text:
            result.message ||
            'Nenhuma capa encontrada. Tente outro termo ou cole uma URL HTTPS manualmente.',
        });
      }
    } catch {
      if (!controller.signal.aborted) {
        setSuggestions([]);
        setSearchNotice({
          tone: 'error',
          text: 'Falha de conexão ao buscar capas. Você pode tentar novamente ou colar uma URL HTTPS abaixo.',
        });
        setShowManualUrl(true);
      }
    } finally {
      if (!controller.signal.aborted) {
        setSearching(false);
      }
    }
  };

  const handleSelectSuggestion = (item: BookCoverSuggestion) => {
    onChangeCoverUrl(item.coverUrl);
    onResetPreviewStatus?.();
  };

  const handleClearCover = () => {
    onChangeCoverUrl('');
    onResetPreviewStatus?.();
  };

  const visibleSuggestions = suggestions.filter((s) => !failedThumbIds[s.id]);
  const normalizedCurrentUrl = coverValidation.valid
    ? coverValidation.normalized
    : null;

  return (
    <div className="rounded-xl border-2 border-[#231915]/25 bg-[#fdf9ef] p-3.5 sm:p-4 space-y-3 dark:border-[#8FA396]/35 dark:bg-[#1E2621]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#231915] dark:text-[#F5EFE1]">
          <ImageIcon className="w-4 h-4 text-[#1f56d6] dark:text-[#82B7FF]" aria-hidden="true" />
          <span>Capa do livro (opcional)</span>
        </div>

        {coverUrl.trim() && (
          <button
            type="button"
            disabled={disabled}
            onClick={handleClearCover}
            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#231915]/30 bg-white hover:bg-[#ebdcb9] text-xs font-bold text-[#554238] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50 dark:border-[#8FA396]/35 dark:bg-[#232C27] dark:hover:bg-[#324038] dark:text-[#C9C0AE]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Usar capa padrão</span>
          </button>
        )}
      </div>

      {/* Automatic Cover Search Bar (User-triggered only) */}
      <div className="space-y-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 text-[#7a6452] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none dark:text-[#C9C0AE]"
              aria-hidden="true"
            />
            <input
              id={`${inputId}-search`}
              type="text"
              value={quickQuery}
              disabled={disabled || searching}
              onChange={(e) => setQuickQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleRunCoverSearch();
                }
              }}
              placeholder={
                bookTitle.trim()
                  ? `Opcional: outro termo ou ISBN (usa "${bookTitle.trim().slice(0, 26)}")`
                  : 'Buscar por título, autor ou ISBN...'
              }
              aria-label="Buscar capa por título, autor ou ISBN"
              className="w-full min-h-[42px] pl-9 pr-8 py-2 rounded-xl bg-white border-2 border-[#231915]/25 focus:border-[#231915] focus:outline-none text-xs sm:text-sm text-[#231915] placeholder:text-[#8a7560] dark:bg-[#232C27] dark:border-[#8FA396]/35 dark:text-[#F5EFE1] dark:placeholder:text-[#9F9584]"
            />
            {quickQuery && (
              <button
                type="button"
                onClick={() => setQuickQuery('')}
                aria-label="Limpar termo de busca de capa"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#6b5645] hover:text-[#231915] hover:bg-[#efe1c2] cursor-pointer dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={disabled || searching}
            onClick={() => void handleRunCoverSearch()}
            className="min-h-[42px] px-4 py-2 rounded-xl border-2 border-[#231915] bg-[#f8d35c] hover:bg-[#f2c438] text-[#231915] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-[0_2px_0_#231915] cursor-pointer whitespace-nowrap disabled:opacity-60 dark:border-[#231B15] dark:shadow-[0_2px_0_#080B09]"
          >
            {searching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Buscando...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>Buscar capas</span>
              </>
            )}
          </button>
        </div>

        <p className="text-[11px] text-[#5b483a] leading-snug">
          Toque em <strong>Buscar capas</strong> para usar o título/autor preenchidos acima ou pesquise por ISBN.
        </p>
      </div>

      {/* Feedback Notice */}
      {searchNotice && (
        <div
          role={searchNotice.tone === 'error' ? 'alert' : 'status'}
          className={`p-2.5 rounded-lg border text-xs font-semibold flex items-start gap-2 ${
            searchNotice.tone === 'error'
              ? 'border-[#d63628]/45 bg-[#fef2f2] text-[#991b1b] dark:bg-[#381B1B] dark:text-[#FF8A7A]'
              : 'border-[#231915]/20 bg-[#f9f1de] text-[#554238] dark:border-[#8FA396]/25 dark:bg-[#212A25] dark:text-[#C9C0AE]'
          }`}
        >
          <AlertTriangle
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              searchNotice.tone === 'error' ? 'text-[#d63628] dark:text-[#FF8A7A]' : 'text-[#b45309] dark:text-[#F7D463]'
            }`}
            aria-hidden="true"
          />
          <span>{searchNotice.text}</span>
        </div>
      )}

      {/* Visual Suggestions Grid */}
      {visibleSuggestions.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#4a3629]">
              Toque em uma capa para selecionar ({visibleSuggestions.length})
            </p>
            <button
              type="button"
              onClick={() => {
                setSuggestions([]);
                setSearchNotice(null);
              }}
              className="text-[11px] font-bold text-[#6b5645] hover:text-[#231915] cursor-pointer dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
            >
              Ocultar sugestões
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {visibleSuggestions.map((item) => {
              const isSelected = normalizedCurrentUrl === item.coverUrl;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSelectSuggestion(item)}
                  aria-pressed={isSelected}
                  className={`group text-left p-2 rounded-xl border-2 transition-all cursor-pointer flex flex-col gap-1.5 ${
                    isSelected
                      ? 'border-[#187a4e] bg-[#ecfdf5] shadow-[0_2px_0_#187a4e] dark:border-[#62D39A] dark:bg-[#163326]'
                      : 'border-[#231915]/20 bg-white hover:border-[#231915] hover:bg-[#f9f1de]/60 dark:border-[#8FA396]/25 dark:bg-[#232C27] dark:hover:bg-[#2B3630]'
                  }`}
                >
                  <div className="relative w-full aspect-[2/3] rounded-md overflow-hidden border border-[#231915]/30 bg-[#3b2016] dark:border-[#8FA396]/35">
                    <img
                      src={item.coverUrl}
                      alt={`Sugestão de capa: ${item.title}`}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      onError={() => {
                        setFailedThumbIds((prev) => ({
                          ...prev,
                          [item.id]: true,
                        }));
                      }}
                      className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform"
                    />
                    {isSelected && (
                      <div className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-[#187a4e] border-2 border-white text-white flex items-center justify-center shadow">
                        <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[11px] font-bold text-[#231915] line-clamp-2 leading-tight dark:text-[#F5EFE1]">
                      {item.title}
                    </p>
                    <p className="text-[10px] font-medium text-[#5b483a] truncate">
                      {item.author}
                    </p>
                    <p className="text-[9px] font-semibold text-[#7a6452] truncate dark:text-[#C9C0AE]">
                      {SOURCE_LABELS[item.source]}
                      {item.publishedYear ? ` · ${item.publishedYear}` : ''}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Manual HTTPS URL Fallback */}
      <div className="pt-2 border-t border-[#231915]/15 space-y-2 dark:border-[#8FA396]/25">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={inputId}
            className="text-[11px] font-bold text-[#4a3629]"
          >
            Link manual da capa (HTTPS)
          </label>
          {!coverUrl.trim() && (
            <button
              type="button"
              onClick={() => setShowManualUrl((v) => !v)}
              className="text-[11px] font-bold text-[#1f56d6] hover:underline cursor-pointer dark:text-[#82B7FF]"
            >
              {showManualUrl ? 'Recolher campo manual' : 'Colar URL manualmente'}
            </button>
          )}
        </div>

        {(showManualUrl || Boolean(coverUrl.trim())) && (
          <input
            id={inputId}
            type="url"
            disabled={disabled}
            maxLength={MAX_BOOK_COVER_URL_LENGTH}
            value={coverUrl}
            onChange={(e) => {
              onChangeCoverUrl(e.target.value);
              onResetPreviewStatus?.();
            }}
            placeholder="https://exemplo.com/capa-do-livro.jpg"
            className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border-2 border-[#231915]/25 focus:border-[#231915] focus:outline-none text-xs sm:text-sm text-[#231915] dark:bg-[#232C27] dark:border-[#8FA396]/35 dark:text-[#F5EFE1]"
          />
        )}

        {!coverValidation.valid && coverValidation.error && (
          <p
            role="alert"
            className="text-xs font-bold text-[#b42318] flex items-center gap-1.5"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{coverValidation.error}</span>
          </p>
        )}

        {coverValidation.valid &&
          coverValidation.normalized &&
          previewImageStatus === 'error' && (
            <p className="text-xs font-semibold text-[#9a5700] flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                Não foi possível carregar esta imagem agora — a capa ilustrada padrão será exibida como proteção.
              </span>
            </p>
          )}

        <p className="text-[11px] text-[#6b5645] leading-snug dark:text-[#C9C0AE]">
          Aceita apenas links <strong>https://</strong> (até {MAX_BOOK_COVER_URL_LENGTH} caracteres, sem Base64). Deixe vazio para usar a encadernação ilustrada de Lendora.
        </p>
      </div>
    </div>
  );
};
