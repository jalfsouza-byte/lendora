import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  return (
    <>
      <section
        aria-label="Instalar aplicativo Lendora"
        className="collectible-card rounded-2xl p-4 sm:p-5 parchment-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <img
            src="/pwa-192x192.png"
            alt="Ícone do aplicativo Lendora"
            className="w-12 h-12 rounded-xl border-2 border-[#231915] object-cover shrink-0 shadow-[0_2px_0_#231915] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]"
          />
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#231915] flex items-center gap-1.5 dark:text-[#F5EFE1]">
              <Smartphone className="w-4 h-4 text-[#145338] shrink-0 dark:text-[#62D39A]" />
              <span>Instalar Lendora</span>
            </h2>
            <p className="text-xs text-[#554238] mt-0.5 dark:text-[#C9C0AE]">
              Adicione à tela inicial para abrir em tela cheia como um aplicativo.
            </p>
          </div>
        </div>

        <div className="shrink-0">
          {isInstallable ? (
            <button
              type="button"
              onClick={() => void install()}
              className="board-button bg-[#145338] text-[#FAF5E8] px-4 py-2 min-h-[42px] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Instalar app</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="board-button bg-[#145338] text-[#FAF5E8] px-4 py-2 min-h-[42px] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Share className="w-4 h-4" />
              <span>Instalar no iPhone</span>
            </button>
          )}
        </div>
      </section>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Como instalar o Lendora no iPhone ou iPad"
        >
          <div className="collectible-card rounded-2xl max-w-sm w-full p-5 sm:p-6 parchment-surface space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-display text-lg font-bold text-[#231915] dark:text-[#F5EFE1]">
                Instalar no iPhone / iPad
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Fechar instruções"
                className="p-1.5 rounded-lg text-[#554238] hover:bg-[#ebdcb9] cursor-pointer dark:text-[#C9C0AE] dark:hover:bg-[#324038]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="space-y-2 text-sm text-[#554238] list-decimal list-inside dark:text-[#C9C0AE]">
              <li>
                Toque no botão <strong className="text-[#231915] dark:text-[#F5EFE1]">Compartilhar</strong> na barra do Safari.
              </li>
              <li>
                Role para baixo e toque em{' '}
                <strong className="text-[#231915] dark:text-[#F5EFE1]">Adicionar à Tela de Início</strong>.
              </li>
              <li>
                Confirme tocando em <strong className="text-[#231915] dark:text-[#F5EFE1]">Adicionar</strong>.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="board-button w-full bg-[#145338] text-[#FAF5E8] py-2.5 min-h-[42px] rounded-xl text-sm font-bold cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
};
