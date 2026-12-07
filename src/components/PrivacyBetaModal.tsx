import React, { useEffect, useState } from 'react';
import { ExternalLink, ShieldCheck, Sparkles, X } from 'lucide-react';

export type PrivacyBetaTab = 'beta' | 'privacy';

export const LENDORA_SUPPORT_WHATSAPP_URL = 'https://wa.me/5531992026435';

interface PrivacyBetaModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: PrivacyBetaTab;
}

export const PrivacyBetaModal: React.FC<PrivacyBetaModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'beta',
}) => {
  const [activeTab, setActiveTab] = useState<PrivacyBetaTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#231B15]/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-beta-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full sm:max-w-2xl max-h-[90dvh] rounded-t-3xl sm:rounded-2xl bg-[#FAF5E8] border-2 border-[#231B15] shadow-[0_6px_0_#231B15] flex flex-col overflow-hidden dark:bg-[#1B221E] dark:border-[#64766B] dark:shadow-[0_6px_0_#080B09]">
        {/* Header */}
        <div className="bg-[#145338] text-[#FAF5E8] px-5 sm:px-6 py-4 border-b-2 border-[#231B15] flex items-center justify-between gap-3 shrink-0 dark:border-[#64766B]">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-[#F5CE52] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="privacy-beta-modal-title"
                className="font-display text-lg sm:text-xl font-bold leading-tight truncate"
              >
                Privacidade &amp; Beta
              </h2>
              <p className="text-xs text-[#FAF5E8]/85 truncate">
                Lendora · Transparência, dados mínimos e controle do leitor
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de Privacidade e Beta"
            className="min-h-[44px] min-w-[44px] rounded-xl border-2 border-[#FAF5E8]/35 bg-[#145338] hover:bg-[#0f422c] text-[#FAF5E8] flex items-center justify-center cursor-pointer transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-5 sm:px-6 pt-4 pb-3 bg-[#F2EBD9] border-b border-[#231B15]/15 shrink-0 dark:bg-[#212A25] dark:border-[#8FA396]/25">
          <div
            role="tablist"
            aria-label="Seções de Privacidade e Beta"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar p-1 rounded-xl bg-[#FAF5E8] border-2 border-[#231B15]/20 dark:bg-[#1B221E] dark:border-[#8FA396]/25"
          >
            <button
              type="button"
              role="tab"
              id="tab-beta"
              aria-selected={activeTab === 'beta'}
              aria-controls="panel-beta"
              onClick={() => setActiveTab('beta')}
              className={`flex-1 w-auto min-w-fit shrink-0 min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] ${
                activeTab === 'beta'
                  ? 'bg-[#145338] text-[#FAF5E8] shadow-[0_2px_0_#231B15] dark:shadow-[0_2px_0_#080B09]'
                  : 'text-[#231B15] hover:bg-[#F2EBD9] dark:text-[#F5EFE1] dark:hover:bg-[#2B3630]'
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Aviso de Versão Beta</span>
            </button>

            <button
              type="button"
              role="tab"
              id="tab-privacy"
              aria-selected={activeTab === 'privacy'}
              aria-controls="panel-privacy"
              onClick={() => setActiveTab('privacy')}
              className={`flex-1 w-auto min-w-fit shrink-0 min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] ${
                activeTab === 'privacy'
                  ? 'bg-[#145338] text-[#FAF5E8] shadow-[0_2px_0_#231B15] dark:shadow-[0_2px_0_#080B09]'
                  : 'text-[#231B15] hover:bg-[#F2EBD9] dark:text-[#F5EFE1] dark:hover:bg-[#2B3630]'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Privacidade &amp; LGPD</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="px-5 sm:px-6 py-5 overflow-y-auto space-y-5 text-sm text-[#231B15] leading-relaxed dark:text-[#F5EFE1]">
          {activeTab === 'beta' ? (
            <div
              id="panel-beta"
              role="tabpanel"
              aria-labelledby="tab-beta"
              className="space-y-5"
            >
              <section className="space-y-1.5">
                <h3 className="font-display text-base sm:text-lg font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  O Lendora está em Fase Beta
                </h3>
                <p className="text-[#4A3B31] dark:text-[#C9C0AE]">
                  Você está utilizando uma versão de testes abertos em evolução contínua. Durante a fase Beta, ajustamos fluxos de leitura, visual do tabuleiro e recursos dos Clubes com base no retorno real de quem lê todos os dias.
                </p>
              </section>

              <section className="pt-4 border-t border-[#231B15]/15 space-y-1.5 dark:border-[#8FA396]/25">
                <h3 className="font-display text-base font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  Cuidado com seu progresso e backup
                </h3>
                <p className="text-[#4A3B31] dark:text-[#C9C0AE]">
                  Projetamos o Lendora para preservar seu histórico de livros, sessões e voltas no tabuleiro em todas as atualizações. Ainda assim, durante o Beta, recomendamos manter uma cópia extra de tempos em tempos usando <strong>Perfil → Exportar JSON</strong> (especialmente se você usa apenas o modo local no navegador).
                </p>
              </section>

              <section className="pt-4 border-t border-[#231B15]/15 space-y-1.5 dark:border-[#8FA396]/25">
                <h3 className="font-display text-base font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  Dúvidas, bugs ou sugestões
                </h3>
                <p className="text-[#4A3B31] dark:text-[#C9C0AE]">
                  Encontrou algum comportamento inesperado ou quer sugerir melhorias? Fale diretamente com nossa equipe pelo WhatsApp usando o botão de contato abaixo.
                </p>
              </section>
            </div>
          ) : (
            <div
              id="panel-privacy"
              role="tabpanel"
              aria-labelledby="tab-privacy"
              className="space-y-5"
            >
              <section className="space-y-1.5">
                <h3 className="font-display text-base sm:text-lg font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  1. Uso local no navegador (sem login)
                </h3>
                <p className="text-[#4A3B31] dark:text-[#C9C0AE]">
                  Você pode usar o Lendora sem criar conta. Nesse modo, todos os seus livros, páginas, cronômetros, carimbos e troféus ficam armazenados exclusivamente no seu navegador (<em>localStorage</em>), funcionando offline. Se você limpar os dados do navegador ou trocar de aparelho sem exportar um backup JSON, o histórico local não poderá ser recuperado.
                </p>
              </section>

              <section className="pt-4 border-t border-[#231B15]/15 space-y-1.5 dark:border-[#8FA396]/25">
                <h3 className="font-display text-base font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  2. Sincronização com conta Google (opcional)
                </h3>
                <p className="text-[#4A3B31] dark:text-[#C9C0AE]">
                  Ao optar por entrar com sua conta Google via <strong>Firebase Authentication</strong>, sincronizamos seu progresso no <strong>Cloud Firestore</strong> usando apenas os dados mínimos necessários: identificador da conta, nome de exibição, foto de perfil opcional e seus registros de leitura no app. Não acessamos e-mails, arquivos ou contatos da sua conta Google, e nunca vendemos dados pessoais.
                </p>
              </section>

              <section className="pt-4 border-t border-[#231B15]/15 space-y-1.5 dark:border-[#8FA396]/25">
                <h3 className="font-display text-base font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  3. Privacidade opt-in nos Clubes de Leitura
                </h3>
                <p className="text-[#4A3B31] dark:text-[#C9C0AE]">
                  A participação em Clubes é voluntária e guiada por privacidade desde o início. Seus livros nascem <strong>privados por padrão</strong>, e qualquer compartilhamento — posição na trilha, presença em rankings ou títulos da sua estante — depende da sua escolha explícita (<em>opt-in</em>) e pode ser desativado a qualquer momento nas configurações do Clube.
                </p>
              </section>

              <section className="pt-4 border-t border-[#231B15]/15 space-y-2 dark:border-[#8FA396]/25">
                <h3 className="font-display text-base font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  4. Seus direitos (LGPD) e Termos de Uso
                </h3>
                <p className="text-[#4A3B31] dark:text-[#C9C0AE]">
                  Em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018), você mantém controle direto sobre suas informações e pode a qualquer momento:
                </p>
                <ul className="list-disc pl-5 space-y-1.5 text-[#4A3B31] dark:text-[#C9C0AE]">
                  <li>
                    <strong>Exportar seu backup em JSON</strong> com todo o seu histórico na aba Perfil;
                  </li>
                  <li>
                    <strong>Desativar compartilhamentos</strong> (trilha, rankings ou livros) ou <strong>sair de qualquer Clube</strong> quando desejar;
                  </li>
                  <li>
                    <strong>Reiniciar o salvamento local</strong> pelo Perfil ou <strong>solicitar exclusão completa dos dados na nuvem</strong> pelo nosso canal de WhatsApp.
                  </li>
                </ul>
                <p className="text-xs text-[#5C4C40] pt-1 dark:text-[#C9C0AE]">
                  Ao utilizar o Lendora, você concorda em usar os Clubes de forma respeitosa e compreende que o serviço está em fase Beta, oferecido como ferramenta pessoal e comunitária de incentivo à leitura.
                </p>
              </section>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-[#F2EBD9] border-t-2 border-[#231B15]/20 flex flex-wrap items-center justify-between gap-3 shrink-0 dark:bg-[#212A25] dark:border-[#8FA396]/25">
          <a
            href={LENDORA_SUPPORT_WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 py-2 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] shadow-[0_2px_0_#231B15] active:translate-y-[1px] active:shadow-none text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#231B15] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:shadow-[0_2px_0_#080B09]"
          >
            <span>Contato via WhatsApp</span>
            <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
          </a>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] hover:bg-[#ede4cf] text-[#231B15] text-xs sm:text-sm font-bold cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#64766B] dark:bg-[#1B221E] dark:text-[#F5EFE1]"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
