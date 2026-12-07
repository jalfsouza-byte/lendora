import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { formatCloudErrorForUser } from '@/src/firebase/firebase';

interface CloudErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class CloudErrorBoundary extends React.Component<
  { children: React.ReactNode },
  CloudErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): CloudErrorBoundaryState {
    return {
      hasError: true,
      message: formatCloudErrorForUser(error),
    };
  }

  componentDidCatch(error: unknown) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen lendora-canvas flex items-center justify-center p-4">
          <div className="collectible-card rounded-2xl max-w-md w-full p-6 parchment-surface space-y-4 text-center">
            <div className="w-12 h-12 mx-auto rounded-xl border-2 border-[#231915] bg-[#f8d35c] text-[#231915] flex items-center justify-center dark:border-[#231B15]">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="font-display text-xl font-bold text-[#231915] dark:text-[#F5EFE1]">
              Algo interrompeu a página
            </h1>
            <p className="text-sm text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
              {this.state.message ||
                'Seu progresso continua protegido localmente. Recarregue a página para continuar sua aventura.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="board-button bg-[#187a4e] text-[#fdf9ef] px-5 py-2.5 min-h-[44px] rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>Recarregar Aventura</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
