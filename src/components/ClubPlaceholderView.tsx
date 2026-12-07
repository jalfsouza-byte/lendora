import React from 'react';
import { Compass, Shield, Sparkles, Users } from 'lucide-react';
import { PAWNS } from '@/src/config/gameConfig';
import { PawnAvatar } from '@/src/components/IllustratedIcons';
import type { ScreenId } from '@/src/types/game';

interface ClubPlaceholderViewProps {
  onNavigate: (screen: ScreenId) => void;
}

export const ClubPlaceholderView: React.FC<ClubPlaceholderViewProps> = ({
  onNavigate,
}) => {
  return (
    <div className="max-w-xl mx-auto px-4 py-6 space-y-5">
      <section className="collectible-card rounded-2xl overflow-hidden parchment-surface">
        <div className="px-5 py-4 bg-[#1f56d6] text-[#fdf9ef] border-b-2 border-[#231915] flex items-center gap-3 dark:border-[#64766B]">
          <div className="w-11 h-11 rounded-xl border-2 border-[#231915] bg-[#f8d35c] text-[#231915] flex items-center justify-center shadow-[0_3px_0_#231915] shrink-0 dark:border-[#231B15] dark:shadow-[0_3px_0_#080B09]">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold opacity-90">
              Em preparação · Próxima etapa
            </p>
            <h1 className="font-display text-2xl font-bold leading-tight">
              Clubes de Aventura
            </h1>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* 4 Character Avatars Gathering Together */}
          <div className="flex items-center justify-center -space-x-2 py-2">
            {PAWNS.map((pawn) => (
              <PawnAvatar key={pawn.id} pawnId={pawn.id} size="md" />
            ))}
          </div>

          <p className="text-sm text-[#554238] leading-relaxed text-center dark:text-[#C9C0AE]">
            Em breve você poderá reunir amigos no mesmo tabuleiro de leitura,
            ver os peões uns dos outros caminhando pela trilha e celebrar cada
            livro concluído em conjunto.
          </p>

          <div className="space-y-2.5 text-xs text-[#231915] dark:text-[#F5EFE1]">
            <div className="p-3 rounded-xl border-2 border-[#231915]/20 bg-[#fdf9ef] flex items-start gap-2.5 dark:border-[#8FA396]/25 dark:bg-[#1E2621]">
              <Sparkles className="w-4 h-4 text-[#d63628] shrink-0 mt-0.5 dark:text-[#FF8A7A]" />
              <div>
                <p className="font-bold">Peões compartilhados na trilha</p>
                <p className="text-[#554238] dark:text-[#C9C0AE]">
                  A jornada vertical já está preparada para exibir múltiplos
                  personagens na mesma casa.
                </p>
              </div>
            </div>
            <div className="p-3 rounded-xl border-2 border-[#231915]/20 bg-[#fdf9ef] flex items-start gap-2.5 dark:border-[#8FA396]/25 dark:bg-[#1E2621]">
              <Shield className="w-4 h-4 text-[#187a4e] shrink-0 mt-0.5 dark:text-[#62D39A]" />
              <div>
                <p className="font-bold">Seu progresso local está seguro</p>
                <p className="text-[#554238] dark:text-[#C9C0AE]">
                  Tudo que você ler agora continua salvo no seu dispositivo e
                  pronto para acompanhar você quando os Clubes chegarem.
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('board')}
            className="w-full min-h-[48px] board-button bg-[#d63628] text-[#fdf9ef] px-4 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Compass className="w-4 h-4" />
            <span>Voltar para minha Jornada</span>
          </button>
        </div>
      </section>
    </div>
  );
};
