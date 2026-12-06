import type { ScreenId } from '@/src/types/game';

export interface ReturnNavigationTarget {
  targetScreen: ScreenId;
  label: string;
}

/**
 * Identifies secondary hub screens launched from Club or Journey shortcuts
 * (Desafios / Bingo and Coleções / Troféus) so the app can provide a single
 * clean return action back to the user's previous screen without duplicating views.
 */
export function isSecondaryAdventureScreen(screen: ScreenId): boolean {
  return (
    screen === 'challenges' ||
    screen === 'bingo' ||
    screen === 'epics' ||
    screen === 'trophies'
  );
}

/**
 * Resolves the contextual back destination and label for Desafios & Coleções
 * across both club and non-club/local modes.
 */
export function resolveReturnNavigation(
  returnScreen: ScreenId | null,
  hasActiveClub: boolean
): ReturnNavigationTarget {
  switch (returnScreen) {
    case 'club':
      return {
        targetScreen: 'club',
        label: hasActiveClub ? 'Voltar ao Clube' : 'Voltar para Clubes',
      };
    case 'board':
      return {
        targetScreen: 'board',
        label: 'Voltar para a Jornada',
      };
    case 'library':
      return {
        targetScreen: 'library',
        label: 'Voltar para a Estante',
      };
    case 'friends':
      return {
        targetScreen: 'friends',
        label: 'Voltar para Amigos',
      };
    case 'shop':
      return {
        targetScreen: 'shop',
        label: 'Voltar para a Loja',
      };
    case 'profile':
      return {
        targetScreen: 'profile',
        label: 'Voltar ao Perfil',
      };
    case 'timer':
      return {
        targetScreen: 'timer',
        label: 'Voltar à Leitura',
      };
    default:
      return {
        targetScreen: hasActiveClub ? 'club' : 'board',
        label: hasActiveClub ? 'Voltar ao Clube' : 'Voltar para a Jornada',
      };
  }
}
