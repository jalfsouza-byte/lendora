import React, { useEffect, useState } from 'react';
import { getAuth } from 'firebase/auth';
import {
  Check,
  ChevronDown,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  FolderHeart,
  Loader2,
  Lock,
  MessageCircle,
  Palette,
  QrCode,
  ShieldCheck,
  Sparkles,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import {
  PREMIUM_WHATSAPP_DISPLAY,
  buildPremiumRequestMessage,
  buildPremiumWhatsAppUrl,
  type PremiumFeatureKey,
  type UserPlanEntitlement,
} from '@/src/types/plan';
import { PREMIUM_PAWNS } from '@/src/config/gameConfig';
import { MascotStickerSilhouette } from '@/src/components/CharacterMascots';
import type { CloudAuthUser } from '@/src/types/game';

const CREATE_PIX_ENDPOINT =
  'https://lendora-mercadopago.jalfsouza.workers.dev/api/mp/create-pix';
const PIX_AMOUNT_LABEL = 'R$ 19,90';

interface PixChargeData {
  paymentId: string;
  status: string;
  amount: number;
  qrCode: string | null;
  qrCodeBase64: string | null;
  ticketUrl: string | null;
}

interface PremiumFeatureModalProps {
  isOpen: boolean;
  onClose: () => void;
  entitlement: UserPlanEntitlement;
  cloudUser: CloudAuthUser | null;
  highlightedFeature?: PremiumFeatureKey;
  contextLabel?: string | null;
}

export const PremiumFeatureModal: React.FC<PremiumFeatureModalProps> = ({
  isOpen,
  onClose,
  entitlement,
  cloudUser,
  highlightedFeature = 'general',
  contextLabel = null,
}) => {
  const [copiedRequest, setCopiedRequest] = useState(false);
  const [copiedPixCode, setCopiedPixCode] = useState(false);
  const [isGeneratingPix, setIsGeneratingPix] = useState(false);
  const [pixError, setPixError] = useState<string | null>(null);
  const [pixCharge, setPixCharge] = useState<PixChargeData | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setCopiedRequest(false);
      setCopiedPixCode(false);
      setPixError(null);
      setIsGeneratingPix(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isPremium = entitlement.tier === 'premium';

  const contextHeadline =
    highlightedFeature === 'premium_pawns'
      ? contextLabel
        ? `${contextLabel} é exclusivo Premium`
        : 'Personagens exclusivos Premium'
      : highlightedFeature === 'pawn_colors'
      ? contextLabel
        ? `Cor "${contextLabel}" é exclusiva Premium`
        : 'Variações de cor são exclusivas Premium'
      : highlightedFeature === 'premium_accessories'
      ? contextLabel
        ? `${contextLabel} é exclusivo Premium`
        : 'Coleção Mundo Bruxo é exclusiva Premium'
      : highlightedFeature === 'library_collections'
      ? contextLabel
        ? `Organize "${contextLabel}" em coleções no Premium`
        : 'Listas e coleções extras na estante são Premium'
      : highlightedFeature === 'reading_notes'
      ? contextLabel
        ? `Notas de leitura de "${contextLabel}" são Premium`
        : 'Notas de leitura e citações por livro são Premium'
      : highlightedFeature === 'dual_clubs'
      ? 'Clube próprio + 1 externo é Premium'
      : isPremium
      ? 'Seu acesso Lendora Premium está ativo'
      : 'Apoie o Lendora e desbloqueie o Premium';

  const requestTemplate = buildPremiumRequestMessage(cloudUser);
  const whatsappUrl = buildPremiumWhatsAppUrl(cloudUser);

  const handleCopyRequest = async () => {
    try {
      await navigator.clipboard.writeText(requestTemplate);
      setCopiedRequest(true);
      window.setTimeout(() => setCopiedRequest(false), 2600);
    } catch {
      setCopiedRequest(false);
    }
  };

  const handleGeneratePix = async () => {
    setPixError(null);
    setCopiedPixCode(false);

    if (!cloudUser) {
      setPixError(
        'Entre com a sua conta no Perfil para gerar o Pix vinculado ao seu UID.'
      );
      return;
    }

    setIsGeneratingPix(true);
    try {
      const auth = getAuth();
      const idToken = await auth.currentUser?.getIdToken(true);
      if (!idToken) {
        setPixError(
          'Sessão não encontrada. Faça login novamente para gerar o Pix.'
        );
        return;
      }

      const response = await fetch(CREATE_PIX_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({}),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setPixError(
          typeof data?.error === 'string'
            ? data.error
            : 'Não foi possível gerar o Pix agora. Tente novamente.'
        );
        return;
      }

      setPixCharge({
        paymentId: String(data.paymentId || ''),
        status: String(data.status || 'pending'),
        amount: Number(data.amount ?? 19.9),
        qrCode:
          typeof data.qrCode === 'string' && data.qrCode ? data.qrCode : null,
        qrCodeBase64:
          typeof data.qrCodeBase64 === 'string' && data.qrCodeBase64
            ? data.qrCodeBase64
            : null,
        ticketUrl:
          typeof data.ticketUrl === 'string' && data.ticketUrl
            ? data.ticketUrl
            : null,
      });
    } catch {
      setPixError(
        'Erro de conexão ao gerar o Pix. Verifique sua internet e tente de novo.'
      );
    } finally {
      setIsGeneratingPix(false);
    }
  };

  const handleCopyPixCode = async () => {
    if (!pixCharge?.qrCode) return;
    try {
      await navigator.clipboard.writeText(pixCharge.qrCode);
      setCopiedPixCode(true);
      window.setTimeout(() => setCopiedPixCode(false), 2600);
    } catch {
      setCopiedPixCode(false);
    }
  };

  const isPixApproved = pixCharge?.status === 'approved';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#231B15]/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="premium-modal-title"
      data-testid="premium-feature-modal"
      onClick={onClose}
    >
      <div
        className={`w-full ${
          isPremium ? 'max-w-xl' : 'max-w-3xl'
        } max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border-t-2 sm:border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_-6px_28px_rgba(35,27,21,0.22)] sm:shadow-[0_12px_0_#231B15] text-[#231B15] dark:border-[#64766B] dark:bg-[#1B221E] dark:text-[#F5EFE1]`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Editorial Header */}
        <header className="shrink-0 px-4 sm:px-6 py-4 bg-[#145338] text-[#FAF5E8] border-b-2 border-[#231B15] flex items-start justify-between gap-3 dark:border-[#64766B]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] shadow-[0_2px_0_#231B15] flex items-center justify-center shrink-0 mt-0.5 dark:border-[#231B15] dark:shadow-[0_2px_0_#080B09]">
              <Crown className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-wide text-[#F5CE52] tabular-nums">
                {isPremium
                  ? 'PLANO ATIVO · PREMIUM'
                  : `Lendora Premium · Contribuição única ${PIX_AMOUNT_LABEL}`}
              </p>
              <h2
                id="premium-modal-title"
                className="font-display text-lg sm:text-xl font-bold leading-snug text-[#FAF5E8] mt-0.5 [text-wrap:balance]"
              >
                {contextHeadline}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela Premium"
            className="min-w-[40px] min-h-[40px] rounded-xl border border-[#FAF5E8]/30 bg-[#FAF5E8]/10 hover:bg-[#FAF5E8]/20 text-[#FAF5E8] flex items-center justify-center cursor-pointer shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52] dark:bg-[#1B221E]/10 dark:hover:bg-[#2B3630]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable Editorial Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5">
          {/* Active Premium Welcome State */}
          {isPremium && (
            <section
              data-testid="premium-active-banner"
              className="rounded-2xl border-2 border-[#145338] bg-[#E7F4EC] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 dark:border-[#62D39A]"
            >
              <div className="space-y-1.5 min-w-0">
                <p className="text-xs font-extrabold tracking-wide text-[#145338] inline-flex items-center gap-1.5 dark:text-[#62D39A]">
                  <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>PLANO ATIVO · PREMIUM</span>
                </p>
                <p className="text-sm font-bold text-[#231B15] leading-snug dark:text-[#F5EFE1]">
                  Obrigado por apoiar o Lendora!
                </p>
                <p className="text-xs sm:text-[13px] text-[#3F3229] leading-relaxed dark:text-[#C9C0AE]">
                  Seus personagens exclusivos, variações de cores e acessórios
                  temáticos na loja, listas extras e notas de leitura na estante
                  e 2 vagas de clube (1 próprio + 1 externo) já estão liberados
                  na sua conta.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-5 py-2.5 rounded-xl border-2 border-[#231B15] bg-[#145338] hover:bg-[#0f3f2a] text-[#FAF5E8] text-xs sm:text-sm font-extrabold cursor-pointer shadow-[0_2px_0_#231B15] active:translate-y-[1px] active:shadow-none transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]"
              >
                Continuar aventura
              </button>
            </section>
          )}

          {/* Main Layout: 2-Column Editorial Split on Desktop (Free), Single Flow on Mobile / Active */}
          <div
            className={
              isPremium
                ? 'space-y-4'
                : 'grid grid-cols-1 md:grid-cols-12 gap-5 items-start'
            }
          >
            {/* Primary Column on Free: Desbloqueio automático via Pix (R$ 19,90) */}
            {!isPremium && (
              <section
                data-testid="premium-pix-card"
                aria-label="Desbloqueio automático via Pix"
                className="md:col-span-6 md:order-2 rounded-2xl border-2 border-[#231B15] bg-[#F2EBD9] p-4 sm:p-5 space-y-4 shadow-[0_4px_0_#231B15] dark:border-[#64766B] dark:bg-[#212A25] dark:shadow-[0_4px_0_#080B09]"
              >
                {/* Pix Heading + Golden Price Seal */}
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#145338] dark:text-[#62D39A]">
                      <QrCode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Ativação imediata</span>
                    </div>
                    <h3 className="font-display text-base sm:text-lg font-bold text-[#231B15] leading-snug dark:text-[#F5EFE1]">
                      Desbloqueio automático via Pix ({PIX_AMOUNT_LABEL})
                    </h3>
                    <p className="text-xs text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
                      Pagamento único para apoiar o Lendora. Assim que o Pix for
                      confirmado, seu plano ativa automaticamente.
                    </p>
                  </div>

                  <div
                    data-testid="premium-price-seal"
                    className="px-3 py-1.5 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] shadow-[0_2px_0_#231B15] text-center shrink-0 dark:border-[#231B15] dark:shadow-[0_2px_0_#080B09]"
                  >
                    <span className="block text-[9.5px] font-bold uppercase tracking-wide text-[#5C4C40] leading-none dark:text-[#C9C0AE]">
                      Único
                    </span>
                    <span className="block font-display text-sm sm:text-base font-extrabold tabular-nums leading-tight mt-0.5 whitespace-nowrap">
                      {PIX_AMOUNT_LABEL}
                    </span>
                  </div>
                </div>

                {/* Linked Account UID */}
                <div className="rounded-xl border border-[#231B15]/18 bg-[#FAF5E8] px-3.5 py-2.5 dark:border-[#8FA396]/25 dark:bg-[#1B221E]">
                  {cloudUser ? (
                    <div className="space-y-1">
                      <p className="text-[11px] font-bold text-[#5C4C40] dark:text-[#C9C0AE]">
                        Conta vinculada para ativação automática
                      </p>
                      <code
                        data-testid="premium-account-uid"
                        className="block w-full px-2.5 py-1.5 rounded-lg bg-[#F2EBD9] border border-[#231B15]/15 font-mono text-[11px] text-[#231B15] break-all select-all dark:bg-[#212A25] dark:border-[#8FA396]/25 dark:text-[#F5EFE1]"
                      >
                        {cloudUser.uid}
                      </code>
                    </div>
                  ) : (
                    <p className="text-xs font-semibold text-[#8A5A00] flex items-start gap-2 leading-snug dark:text-[#F7D463]">
                      <Lock
                        className="w-4 h-4 shrink-0 mt-0.5 text-[#B47608] dark:text-[#F7D463]"
                        aria-hidden="true"
                      />
                      <span>
                        Entre com a sua conta no Perfil para gerar o Pix
                        vinculado ao seu usuário.
                      </span>
                    </p>
                  )}
                </div>

                {/* Error Feedback */}
                {pixError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-700/35 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800 leading-snug dark:bg-[#381B1B]"
                  >
                    {pixError}
                  </div>
                )}

                {/* Primary Forest-Green Pix CTA */}
                <button
                  type="button"
                  data-testid="premium-generate-pix-button"
                  onClick={handleGeneratePix}
                  disabled={!cloudUser || isGeneratingPix}
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl border-2 border-[#231B15] bg-[#145338] hover:bg-[#0f3f2a] text-[#FAF5E8] text-sm font-extrabold shadow-[0_3px_0_#231B15] active:translate-y-[1px] active:shadow-[0_1px_0_#231B15] inline-flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-55 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52] tabular-nums dark:border-[#64766B] dark:shadow-[0_3px_0_#080B09]"
                >
                  {isGeneratingPix ? (
                    <>
                      <Loader2
                        className="w-4 h-4 animate-spin shrink-0"
                        aria-hidden="true"
                      />
                      <span>Gerando Pix...</span>
                    </>
                  ) : (
                    <>
                      <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        {pixCharge
                          ? `Gerar novo Pix (${PIX_AMOUNT_LABEL})`
                          : `Gerar Pix (${PIX_AMOUNT_LABEL})`}
                      </span>
                    </>
                  )}
                </button>

                {/* Generated Pix Payment Card */}
                {pixCharge && (
                  <div
                    data-testid="premium-pix-charge"
                    className="rounded-2xl border-2 border-[#145338] bg-[#FAF5E8] p-3.5 sm:p-4 space-y-3.5 dark:border-[#62D39A] dark:bg-[#1B221E]"
                  >
                    {/* Status Header */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#145338] dark:text-[#62D39A]">
                          {isPixApproved ? (
                            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            {isPixApproved
                              ? 'Pagamento aprovado'
                              : 'Aguardando pagamento'}
                          </span>
                        </span>
                        <span className="text-xs font-bold text-[#5C4C40] tabular-nums dark:text-[#C9C0AE]">
                          {PIX_AMOUNT_LABEL}
                        </span>
                      </div>
                      <p className="text-[11.5px] text-[#5C4C40] leading-snug dark:text-[#C9C0AE]">
                        {isPixApproved
                          ? 'Pagamento confirmado! Seu Lendora Premium já está sendo liberado.'
                          : 'Pague pelo app do seu banco usando o QR Code ou Copia e Cola. A ativação acontece automaticamente assim que o pagamento é confirmado.'}
                      </p>
                    </div>

                    {/* Clean White QR Code Frame */}
                    {pixCharge.qrCodeBase64 && (
                      <div className="flex justify-center">
                        <div className="rounded-2xl border border-[#231B15]/15 bg-white p-3 shadow-xs dark:border-[#8FA396]/25 dark:bg-[#232C27]">
                          <img
                            src={`data:image/png;base64,${pixCharge.qrCodeBase64}`}
                            alt="QR Code Pix para ativar o Lendora Premium"
                            className="w-44 h-44 sm:w-48 sm:h-48 block"
                          />
                        </div>
                      </div>
                    )}

                    {/* Pix Copia e Cola */}
                    {pixCharge.qrCode && (
                      <div className="space-y-2">
                        <p className="text-[11px] font-bold text-[#231B15] dark:text-[#F5EFE1]">
                          Pix Copia e Cola
                        </p>
                        <div className="rounded-xl border border-[#231B15]/18 bg-[#F2EBD9]/75 px-3 py-2 dark:border-[#8FA396]/25 dark:bg-[#212A25]/75">
                          <code className="block font-mono text-[10.5px] text-[#231B15] truncate select-all dark:text-[#F5EFE1]">
                            {pixCharge.qrCode}
                          </code>
                        </div>
                        <button
                          type="button"
                          data-testid="premium-copy-pix-button"
                          onClick={handleCopyPixCode}
                          className={`w-full min-h-[42px] px-4 py-2 rounded-xl border-2 border-[#231B15] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#64766B] ${
                            copiedPixCode
                              ? 'bg-[#145338] text-[#FAF5E8]'
                              : 'bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] shadow-[0_2px_0_#231B15] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:shadow-[0_2px_0_#080B09]'
                          }`}
                        >
                          {copiedPixCode ? (
                            <>
                              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>Copiado!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>Copiar código Pix</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {/* Mercado Pago External Link */}
                    {pixCharge.ticketUrl && (
                      <div className="pt-1 border-t border-[#231B15]/10 flex justify-center dark:border-[#8FA396]/25">
                        <a
                          href={pixCharge.ticketUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[36px] px-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#145338] hover:underline underline-offset-2 dark:text-[#62D39A]"
                        >
                          <span>Abrir no Mercado Pago</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* Benefits Showcase Column: "O que o Premium libera" */}
            <section
              aria-label="O que o Premium libera"
              className={
                isPremium ? 'space-y-4' : 'md:col-span-6 md:order-1 space-y-4'
              }
            >
              <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[#231B15]/14 dark:border-[#8FA396]/25">
                <h3 className="font-display text-base sm:text-lg font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  O que o Premium libera
                </h3>
                <span className="text-[11.5px] font-semibold text-[#5C4C40] whitespace-nowrap dark:text-[#C9C0AE]">
                  {isPremium ? 'Liberado na sua conta' : 'Cosméticos, estante e clubes'}
                </span>
              </div>

              {/* Mascot Showcase: Clean 2-Column Portrait Cards (zero awkward text truncation on narrow phones) */}
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                {PREMIUM_PAWNS.map((pawn) => (
                  <div
                    key={pawn.id}
                    data-testid={`premium-mascot-card-${pawn.id}`}
                    className={`rounded-2xl border p-3 flex flex-col items-center text-center gap-2 transition-colors ${
                      highlightedFeature === 'premium_pawns'
                        ? 'border-2 border-[#D9910F] bg-[#FFF8E3] dark:bg-[#312814]'
                        : 'border-[#231B15]/18 bg-[#F2EBD9]/70 dark:border-[#8FA396]/25 dark:bg-[#212A25]/70'
                    }`}
                  >
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#FAF5E8] border border-[#231B15]/15 flex items-center justify-center shrink-0 dark:bg-[#1B221E] dark:border-[#8FA396]/25">
                      <MascotStickerSilhouette
                        pawnId={pawn.id}
                        contourColor={pawn.accentHex}
                        sizeClassName="w-11 h-11 sm:w-12 sm:h-12"
                        filterSize="sm"
                      />
                    </div>
                    <div className="space-y-0.5 min-w-0 w-full">
                      <p className="font-display font-bold text-[13px] sm:text-sm text-[#231B15] leading-snug break-words dark:text-[#F5EFE1]">
                        {pawn.name}
                      </p>
                      <p className="text-[11px] font-medium text-[#5C4C40] leading-snug break-words dark:text-[#C9C0AE]">
                        {pawn.archetype}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Clean Scannable Benefits List */}
              <ul
                data-testid="premium-benefits-list"
                className="space-y-2 text-xs sm:text-[13px] text-[#231B15] dark:text-[#F5EFE1]"
              >
                <li
                  className={`flex items-start gap-2.5 rounded-xl px-3 py-2.5 border transition-colors ${
                    highlightedFeature === 'premium_pawns'
                      ? 'bg-[#FFF8E3] border-[#D9910F]/60 dark:bg-[#312814]'
                      : 'bg-[#F2EBD9]/55 border-[#231B15]/12 dark:bg-[#212A25]/55 dark:border-[#8FA396]/25'
                  }`}
                >
                  <Sparkles
                    className="w-4 h-4 text-[#B47608] shrink-0 mt-0.5 dark:text-[#F7D463]"
                    aria-hidden="true"
                  />
                  <span className="leading-snug">
                    <strong>2 personagens exclusivos:</strong> Lobo Encadernador
                    e Tartaruga Astrônoma no perfil e no tabuleiro.
                  </span>
                </li>

                <li
                  className={`flex items-start gap-2.5 rounded-xl px-3 py-2.5 border transition-colors ${
                    highlightedFeature === 'pawn_colors'
                      ? 'bg-[#FFF8E3] border-[#D9910F]/60 dark:bg-[#312814]'
                      : 'bg-[#F2EBD9]/55 border-[#231B15]/12 dark:bg-[#212A25]/55 dark:border-[#8FA396]/25'
                  }`}
                >
                  <Palette
                    className="w-4 h-4 text-[#145338] shrink-0 mt-0.5 dark:text-[#62D39A]"
                    aria-hidden="true"
                  />
                  <span className="leading-snug">
                    <strong>Cores dos personagens:</strong> desbloqueie e troque
                    variações de cor de pelo e aparência dos mascotes com
                    moedas.
                  </span>
                </li>

                <li
                  className={`flex items-start gap-2.5 rounded-xl px-3 py-2.5 border transition-colors ${
                    highlightedFeature === 'premium_accessories'
                      ? 'bg-[#FFF8E3] border-[#D9910F]/60 dark:bg-[#312814]'
                      : 'bg-[#F2EBD9]/55 border-[#231B15]/12 dark:bg-[#212A25]/55 dark:border-[#8FA396]/25'
                  }`}
                >
                  <Wand2
                    className="w-4 h-4 text-[#B47608] shrink-0 mt-0.5 dark:text-[#F7D463]"
                    aria-hidden="true"
                  />
                  <span className="leading-snug">
                    <strong>Coleções de acessórios exclusivos:</strong> itens
                    temáticos especiais (como a coleção Mundo Bruxo) na loja
                    cosmética.
                  </span>
                </li>

                <li
                  className={`flex items-start gap-2.5 rounded-xl px-3 py-2.5 border transition-colors ${
                    highlightedFeature === 'library_collections' ||
                    highlightedFeature === 'reading_notes'
                      ? 'bg-[#FFF8E3] border-[#D9910F]/60 dark:bg-[#312814]'
                      : 'bg-[#F2EBD9]/55 border-[#231B15]/12 dark:bg-[#212A25]/55 dark:border-[#8FA396]/25'
                  }`}
                >
                  <FolderHeart
                    className="w-4 h-4 text-[#145338] shrink-0 mt-0.5 dark:text-[#62D39A]"
                    aria-hidden="true"
                  />
                  <span className="leading-snug">
                    <strong>
                      Listas/coleções extras na estante e notas de leitura:
                    </strong>{' '}
                    crie coleções temáticas personalizadas para seus livros e
                    registre citações (com página) e impressões pessoais em cada
                    ficha.
                  </span>
                </li>

                <li
                  className={`flex items-start gap-2.5 rounded-xl px-3 py-2.5 border transition-colors ${
                    highlightedFeature === 'dual_clubs'
                      ? 'bg-[#FFF8E3] border-[#D9910F]/60 dark:bg-[#312814]'
                      : 'bg-[#F2EBD9]/55 border-[#231B15]/12 dark:bg-[#212A25]/55 dark:border-[#8FA396]/25'
                  }`}
                >
                  <Users
                    className="w-4 h-4 text-[#145338] shrink-0 mt-0.5 dark:text-[#62D39A]"
                    aria-hidden="true"
                  />
                  <span className="leading-snug">
                    <strong>2 clubes simultâneos:</strong> 1 clube próprio + 1
                    clube de outro usuário (Free: 1 clube por vez).
                  </span>
                </li>
              </ul>

              {/* Dedicated Fair-Play Assurance Card */}
              <div
                data-testid="premium-fairplay-card"
                className="rounded-xl border border-[#145338]/25 bg-[#145338]/[0.06] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#231B15] dark:border-[#62D39A]/25 dark:text-[#F5EFE1]"
              >
                <ShieldCheck
                  className="w-4 h-4 text-[#145338] shrink-0 mt-0.5 dark:text-[#62D39A]"
                  aria-hidden="true"
                />
                <p className="leading-snug">
                  <strong className="text-[#145338] dark:text-[#62D39A]">
                    Zero vantagem competitiva:
                  </strong>{' '}
                  sem casas extras, bônus de ofensiva ou privilégios nos
                  rankings.
                </p>
              </div>
            </section>
          </div>

          {/* Discreet Collapsible WhatsApp Support Footer (always collapsed by default) */}
          {!isPremium && (
            <details
              data-testid="premium-manual-details"
              className="rounded-2xl border border-[#231B15]/18 bg-[#F2EBD9]/55 overflow-hidden group dark:border-[#8FA396]/25 dark:bg-[#212A25]/55"
            >
              <summary className="px-4 py-3 min-h-[44px] text-xs font-bold text-[#231B15] flex items-center justify-between gap-2 cursor-pointer list-none select-none hover:bg-[#F2EBD9] transition-colors dark:text-[#F5EFE1] dark:hover:bg-[#2B3630]">
                <span className="inline-flex items-center gap-2 min-w-0">
                  <MessageCircle
                    className="w-4 h-4 text-[#145338] shrink-0 dark:text-[#62D39A]"
                    aria-hidden="true"
                  />
                  <span>
                    Precisa de ajuda ou quer confirmar pelo WhatsApp?
                  </span>
                </span>
                <ChevronDown
                  className="w-4 h-4 text-[#5C4C40] shrink-0 transition-transform group-open:rotate-180 dark:text-[#C9C0AE]"
                  aria-hidden="true"
                />
              </summary>

              <div className="px-4 pb-4 pt-2.5 border-t border-[#231B15]/12 space-y-3 text-xs text-[#5C4C40] dark:border-[#8FA396]/25 dark:text-[#C9C0AE]">
                <p className="leading-relaxed">
                  O acesso Premium reconhece quem contribui financeiramente com
                  o projeto. Se tiver qualquer dúvida sobre o Pix ou precisar
                  confirmar sua ativação, fale pelo WhatsApp{' '}
                  <strong className="text-[#231B15] whitespace-nowrap dark:text-[#F5EFE1]">
                    {PREMIUM_WHATSAPP_DISPLAY}
                  </strong>
                  {cloudUser ? (
                    <>
                      {' '}
                      informando o UID{' '}
                      <code className="px-1.5 py-0.5 rounded bg-[#FAF5E8] border border-[#231B15]/15 font-mono text-[11px] text-[#231B15] break-all dark:bg-[#1B221E] dark:border-[#8FA396]/25 dark:text-[#F5EFE1]">
                        {cloudUser.uid}
                      </code>
                      .
                    </>
                  ) : (
                    '.'
                  )}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#231B15]/30 bg-[#FAF5E8] hover:border-[#231B15] hover:bg-[#F5CE52]/35 text-[#231B15] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                  >
                    <MessageCircle
                      className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]"
                      aria-hidden="true"
                    />
                    <span>Abrir WhatsApp</span>
                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </a>

                  <button
                    type="button"
                    onClick={handleCopyRequest}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#231B15]/25 bg-[#FAF5E8] hover:border-[#231B15] text-[#231B15] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                  >
                    {copiedRequest ? (
                      <>
                        <Check
                          className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]"
                          aria-hidden="true"
                        />
                        <span>Dados copiados!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Copiar dados para solicitação</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </details>
          )}
        </div>
      </div>
    </div>
  );
};