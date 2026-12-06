import React, { useState } from 'react';
import { BookOpen, Cloud, Compass, Loader2, LogIn, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { CharacterSelectionGrid } from '@/src/components/CharacterMascots';
import { LendoraLogo } from '@/src/components/LendoraLogo';
import { PrivacyBetaModal } from '@/src/components/PrivacyBetaModal';
import { BookCategoryField } from '@/src/components/library/BookCategoryField';
import { canonicalizeBookCategory } from '@/src/components/library/bookVisuals';
import type { CloudAuthUser, PawnId } from '@/src/types/game';
import {
  sanitizePawnIdForPlan,
  type PremiumFeatureKey,
  type UserPlanTier,
} from '@/src/types/plan';

interface OnboardingViewProps {
  cloudUser?: CloudAuthUser | null;
  authBusy?: boolean;
  authError?: string | null;
  showRedirectFallback?: boolean;
  hasPendingClubInvite?: boolean;
  planTier?: UserPlanTier;
  onRequestPremium?: (feature: PremiumFeatureKey, contextLabel?: string) => void;
  onSignInGoogle?: () => void;
  onSignInGoogleRedirect?: () => void;
  onComplete: (input: {
    name: string;
    readerTitle: string;
    pawnId: PawnId;
    initialBook?: {
      title: string;
      author: string;
      totalPages: number;
      genre: string;
      personalReward: string;
    };
  }) => void;
}

const READER_TITLES = [
  'Viajante de Histórias',
  'Guardião de Tomos',
  'Cartógrafo de Capítulos',
  'Cronista da Madrugada',
];

export const OnboardingView: React.FC<OnboardingViewProps> = ({
  cloudUser = null,
  authBusy = false,
  authError = null,
  showRedirectFallback = false,
  hasPendingClubInvite = false,
  planTier = 'free',
  onRequestPremium,
  onSignInGoogle,
  onSignInGoogleRedirect,
  onComplete,
}) => {
  const [name, setName] = useState(cloudUser?.displayName || '');
  const [readerTitle, setReaderTitle] = useState(READER_TITLES[0]);
  const [selectedPawn, setSelectedPawn] = useState<PawnId>('owl');
  const [includeBook, setIncludeBook] = useState(false);
  const [bookTitle, setBookTitle] = useState('');
  const [bookAuthor, setBookAuthor] = useState('');
  const [bookPages, setBookPages] = useState('240');
  const [bookGenre, setBookGenre] = useState('Fantasia');
  const [bookReward, setBookReward] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [showPrivacyBetaModal, setShowPrivacyBetaModal] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Escolha um nome de leitor para iniciar sua jornada.');
      return;
    }
    setErrorMsg('');
    const safePawn = sanitizePawnIdForPlan(selectedPawn, planTier, 'owl');
    onComplete({
      name: name.trim(),
      readerTitle: readerTitle.trim() || READER_TITLES[0],
      pawnId: safePawn,
      initialBook:
        includeBook && bookTitle.trim()
          ? {
              title: bookTitle.trim(),
              author: bookAuthor.trim() || 'Autor desconhecido',
              totalPages: parseInt(bookPages, 10) || 240,
              genre: canonicalizeBookCategory(bookGenre),
              personalReward: bookReward.trim(),
            }
          : undefined,
    });
  };

  return (
    <div className="min-h-screen lendora-canvas relative flex items-center justify-center p-3 sm:p-8">
      <div className="relative z-10 w-full max-w-5xl collectible-card rounded-2xl overflow-hidden bg-[#F2EBD9]">
        {/* Official Lendora Institutional Forest Green Header */}
        <div className="bg-[#145338] text-[#FAF5E8] px-5 sm:px-10 py-6 border-b-2 border-[#231B15] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex flex-col items-start gap-2">
            <h1 className="sr-only">Lendora — Leitura e Expedição</h1>
            <LendoraLogo size="lg" plaque />
            <p className="text-xs font-bold tracking-wide text-[#F5CE52]">
              Leitura e Expedição
            </p>
          </div>
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[#FAF5E8]/90 font-medium">
            <Compass className="w-5 h-5 text-[#F5CE52] shrink-0" />
            <span>Cronômetro de leitura · Estante virtual · Mapa e Clubes</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-10 space-y-8 bg-[#FAF5E8]">
          {hasPendingClubInvite && (
            <div className="p-4 rounded-2xl border-2 border-[#231B15] bg-[#F5CE52]/35 flex items-start gap-3 shadow-[0_3px_0_#231B15]">
              <div className="w-10 h-10 rounded-xl border-2 border-[#231B15] bg-[#231B15] text-[#F5CE52] flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="font-display font-bold text-sm sm:text-base text-[#231B15]">
                  Você recebeu um convite para um Clube de Aventura!
                </p>
                <p className="text-xs text-[#231B15]/85 leading-snug mt-0.5">
                  Seu convite foi guardado com segurança. Entre com sua conta Google ou complete sua ficha de explorador para abrir o convite e solicitar entrada.
                </p>
              </div>
            </div>
          )}

          {/* Cloud Sign-In Banner for returning players or immediate cloud sync */}
          {onSignInGoogle && !cloudUser && (
            <div className="space-y-5">
              <div className="p-4 sm:p-5 rounded-2xl border-2 border-[#231B15] bg-[#F2EBD9] shadow-[0_3px_0_#231B15] flex flex-col gap-3">
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-md border border-[#231B15] bg-[#F5CE52] text-[11px] font-bold tracking-wide text-[#231B15]">
                    Opcional · Nuvem e Clubes
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl border border-[#231915]/25 bg-[#e4f2fb] text-[#1f56d6] flex items-center justify-center shrink-0">
                      <Cloud className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-display font-bold text-sm sm:text-base text-[#231915]">
                        Sincronize com sua conta Google
                      </p>
                      <p className="text-xs sm:text-[13px] text-[#554238] leading-snug mt-0.5">
                        Entre para recuperar uma aventura, salvar seu progresso na nuvem ou participar de Clubes de Leitura.
                      </p>
                      {authError && (
                        <p
                          role="alert"
                          className="text-xs font-bold text-[#d63628] mt-1.5"
                        >
                          {authError}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={onSignInGoogle}
                      className="board-button bg-[#145338] text-[#FAF5E8] px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338]"
                    >
                      {authBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <LogIn className="w-4 h-4" />
                      )}
                      <span>Entrar com Google</span>
                    </button>
                    {showRedirectFallback && onSignInGoogleRedirect && (
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={onSignInGoogleRedirect}
                        className="board-button bg-[#FAF5E8] text-[#231B15] px-3 py-2 min-h-[44px] rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#231B15]"
                      >
                        Login por redirecionamento
                      </button>
                    )}
                  </div>
                </div>
              
                  <p className="pt-2.5 border-t border-[#231B15]/12 text-[11px] sm:text-xs text-[#5C4C40]"><strong className="text-[#231B15]">Sem login também funciona:</strong> preencha sua ficha abaixo e entre direto no tabuleiro no navegador.</p>
                </div>

              <div
                className="flex items-center gap-3"
                role="separator"
                aria-label="Ficha do leitor — começar sem conta ou com conta"
              >
                <span className="h-px flex-1 bg-[#231915]/20" aria-hidden="true" />
                <span className="text-[11px] sm:text-xs font-bold tracking-[0.08em] text-[#554238] text-center sm:whitespace-nowrap">FICHA DO LEITOR · ACESSO IMEDIATO</span>
                <span className="h-px flex-1 bg-[#231915]/20" aria-hidden="true" />
              </div>
            </div>
          )}

          {cloudUser && (
            <div className="space-y-5">
              <div className="px-4 py-3 rounded-xl border-2 border-[#187a4e] bg-[#dcfce7] text-xs font-bold text-[#166534] flex items-center gap-2">
                <Cloud className="w-4 h-4 shrink-0" />
                <span>
                  Conectado como {cloudUser.displayName} ({cloudUser.email}). Complete sua ficha abaixo para salvar na nuvem.
                </span>
              </div>

              <div
                className="flex items-center gap-3"
                role="separator"
                aria-label="Conta conectada. Agora crie seu perfil"
              >
                <span className="h-px flex-1 bg-[#187a4e]/30" aria-hidden="true" />
                <span className="text-xs font-bold tracking-wide text-[#166534] text-center sm:whitespace-nowrap">
                  Conta conectada · Agora crie seu perfil
                </span>
                <span className="h-px flex-1 bg-[#187a4e]/30" aria-hidden="true" />
              </div>
            </div>
          )}

          {/* Step 1: Identity */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-5">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#231915]">
                  01. Ficha do Explorador
                </h2>
                <p className="text-sm text-[#554238] mt-1">
                  {cloudUser
                    ? 'Personalize seu perfil de leitor para registrar suas voltas no tabuleiro e troféus.'
                    : 'Comece agora mesmo. Sem login, seu progresso fica salvo neste navegador e você pode conectar o Google depois sem perder nada.'}
                </p>
              </div>

              <div>
                <label
                  htmlFor="reader-name"
                  className="block text-sm font-bold text-[#231915] mb-1.5"
                >
                  Nome do leitor
                </label>
                <input
                  id="reader-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Clara, João, Helena..."
                  maxLength={40}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border-2 border-[#231915] bg-[#fdf9ef] text-[#231915] font-medium focus:outline-none focus:ring-2 focus:ring-[#d63628]"
                />
              </div>

              <div>
                <label
                  htmlFor="reader-title"
                  className="block text-sm font-bold text-[#231915] mb-1.5"
                >
                  Título na guilda
                </label>
                <input
                  id="reader-title"
                  type="text"
                  value={readerTitle}
                  onChange={(e) => setReaderTitle(e.target.value)}
                  maxLength={45}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border-2 border-[#231915] bg-[#fdf9ef] text-[#231915] font-medium focus:outline-none focus:ring-2 focus:ring-[#1f56d6]"
                />
                <div className="flex flex-wrap gap-2 mt-2">
                  {READER_TITLES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setReaderTitle(t)}
                      className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-xl border-2 border-[#231B15] transition-colors cursor-pointer ${
                        readerTitle === t
                          ? 'bg-[#145338] text-[#FAF5E8] shadow-[0_2px_0_#231B15]'
                          : 'bg-[#F2EBD9] text-[#231B15] hover:bg-[#F5CE52]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional First Book Toggle */}
              <div className="pt-2 border-t border-[#231915]/20">
                <button
                  type="button"
                  onClick={() => setIncludeBook((v) => !v)}
                  className="flex items-center gap-2.5 min-h-[40px] text-sm font-bold text-[#1f56d6] hover:text-[#173fa0] cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>
                    {includeBook
                      ? 'Ocultar cadastro de primeiro livro'
                      : 'Cadastrar meu livro atual agora (opcional)'}
                  </span>
                </button>

                {includeBook && (
                  <div className="mt-4 p-4 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] space-y-3">
                    <input
                      type="text"
                      value={bookTitle}
                      onChange={(e) => setBookTitle(e.target.value)}
                      placeholder="Título do livro"
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#231915] bg-white text-sm"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={bookAuthor}
                        onChange={(e) => setBookAuthor(e.target.value)}
                        placeholder="Autor(a)"
                        className="min-h-[40px] px-3 py-2 rounded-lg border border-[#231915] bg-white text-sm"
                      />
                      <input
                        type="number"
                        min={10}
                        max={3000}
                        value={bookPages}
                        onChange={(e) => setBookPages(e.target.value)}
                        placeholder="Páginas"
                        className="min-h-[40px] px-3 py-2 rounded-lg border border-[#231915] bg-white text-sm tabular-nums"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <BookCategoryField
                        id="onboarding-book-genre"
                        value={bookGenre}
                        onChange={setBookGenre}
                        ariaLabel="Categoria do primeiro livro"
                        selectClassName="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#231915] bg-white text-sm cursor-pointer"
                        inputClassName="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#231915] bg-white text-sm"
                        customPlaceholder="Outra categoria..."
                      />
                      <input
                        type="text"
                        value={bookReward}
                        onChange={(e) => setBookReward(e.target.value)}
                        placeholder="Recompensa ao concluir"
                        className="min-h-[40px] px-3 py-2 rounded-lg border border-[#231915] bg-white text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Step 2: Pawn Selection */}
            <div className="lg:col-span-7 space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#231915]">
                  02. Escolha seu Personagem
                </h2>
                <p className="text-sm text-[#554238] mt-1">
                  Seu peão em silhueta livre estilo adesivo percorrerá as 160 casas dos 4 territórios da Grande Expedição com contorno dourado exclusivo.
                </p>
              </div>

              <CharacterSelectionGrid
                selectedPawnId={selectedPawn}
                onSelect={setSelectedPawn}
                planTier={planTier}
                onRequestPremium={onRequestPremium}
              />
            </div>
          </div>

          {errorMsg && (
            <p className="text-sm font-bold text-[#d63628]" role="alert">
              {errorMsg}
            </p>
          )}

          {/* Bottom Action Strip */}
          <div className="pt-4 border-t-2 border-[#231B15]/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[#5C4C40]">
              <Sparkles className="w-4 h-4 text-[#D63B27] shrink-0" />
              <span>
                Progresso salvo localmente após cada ação importante · Funciona offline
              </span>
            </div>

            <button
              type="submit"
              className="board-button bg-[#F5CE52] text-[#231B15] px-7 py-3 min-h-[46px] rounded-xl font-extrabold text-base cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#145338]"
            >
              Entrar no Tabuleiro
            </button>
          </div>
        </form>

        {/* Discreet Privacy & Beta Footer */}
        <footer className="px-5 sm:px-10 py-3 bg-[#F2EBD9] border-t border-[#231B15]/15 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C4C40]">
          <span>Lendora · Versão Beta · Seus livros começam privados por padrão</span>
          <button
            type="button"
            onClick={() => setShowPrivacyBetaModal(true)}
            className="min-h-[36px] px-1.5 inline-flex items-center gap-1.5 font-semibold text-[#231B15] underline underline-offset-4 decoration-[#231B15]/40 hover:text-[#145338] hover:decoration-[#145338] cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] rounded"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#145338] shrink-0" aria-hidden="true" />
            <span>Privacidade &amp; Beta</span>
          </button>
        </footer>
      </div>

      <PrivacyBetaModal
        isOpen={showPrivacyBetaModal}
        onClose={() => setShowPrivacyBetaModal(false)}
      />
    </div>
  );
};
