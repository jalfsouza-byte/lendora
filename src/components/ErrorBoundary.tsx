import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Erro inesperado na aplicação.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary capturou falha:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen lendora-canvas flex items-center justify-center p-4">
          <div className="collectible-card parchment-surface rounded-2xl max-w-lg w-full p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-3 text-[#d63628] dark:text-[#FF8A7A]">
              <AlertTriangle className="w-7 h-7 shrink-0" />
              <h1 className="font-display text-2xl font-bold text-[#231915] dark:text-[#F5EFE1]">
                Algo interrompeu a partida
              </h1>
            </div>
            <p className="text-sm text-[#554238] dark:text-[#C9C0AE]">
              Seu progresso local permanece protegido no navegador. Recarregue a página para continuar sua expedição.
            </p>
            <p className="text-xs font-mono bg-[#ebdcb9] border border-[#231915]/25 rounded-lg p-3 text-[#231915] break-words dark:bg-[#2B3630] dark:border-[#8FA396]/35 dark:text-[#F5EFE1]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="board-button bg-[#1f56d6] text-[#fdf9ef] px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Recarregar Aventura</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
