import type { BoardRouteVersion, BoardTile, TileKind } from '@/src/types/game';

export const BOARD_ROUTE_VERSION_CLASSIC: BoardRouteVersion = 'classic_40';
export const BOARD_ROUTE_VERSION_EXPEDITION: BoardRouteVersion = 'expedition_160';

export const CLASSIC_BOARD_LENGTH = 40;
export const EXPEDITION_BOARD_LENGTH = 160;
export const TERRITORY_LENGTH = 40;
export const SEGMENT_LENGTH = 10;

export interface BoardSegmentDefinition {
  segmentNumber: number; // 1..16
  territoryId: number; // 1..4
  indexInTerritory: number; // 1..4
  startTile: number;
  endTile: number;
  name: string;
  milestoneTitle: string;
  milestoneSubtitle: string;
  landmarkMotif: 'leaf' | 'compass' | 'star' | 'crown';
}

export interface BoardTerritoryDefinition {
  id: number; // 1..4
  key: 'bosques' | 'porto' | 'colinas' | 'jardins';
  name: string;
  shortName: string;
  subtitle: string;
  rangeStart: number;
  rangeEnd: number;
  completionTitle: string;
  completionDescription: string;
  accentHex: string;
  badgeHex: string;
  darkHex: string;
  cardBgHex: string;
  borderHex: string;
  pathStrokeHex: string;
  segments: BoardSegmentDefinition[];
}

export const BOARD_TERRITORIES: BoardTerritoryDefinition[] = [
  {
    id: 1,
    key: 'bosques',
    name: 'Bosques da Manhã',
    shortName: 'Bosques',
    subtitle: 'Trilhas de folhas douradas, riachos serenos e clareiras de leitura.',
    rangeStart: 1,
    rangeEnd: 40,
    completionTitle: 'Bosques da Manhã Concluído!',
    completionDescription:
      'Você atravessou todas as 40 casas dos Bosques da Manhã. O horizonte marítimo do Porto dos Mapas se abre adiante!',
    accentHex: '#187a4e',
    badgeHex: '#146640',
    darkHex: '#0f472d',
    cardBgHex: '#eff6ee',
    borderHex: '#bad6bf',
    pathStrokeHex: '#9ac4a2',
    segments: [
      {
        segmentNumber: 1,
        territoryId: 1,
        indexInTerritory: 1,
        startTile: 1,
        endTile: 10,
        name: 'Portão das Folhas',
        milestoneTitle: 'Mirante do Orvalho',
        milestoneSubtitle: 'Primeiras 10 casas da Grande Expedição',
        landmarkMotif: 'leaf',
      },
      {
        segmentNumber: 2,
        territoryId: 1,
        indexInTerritory: 2,
        startTile: 11,
        endTile: 20,
        name: 'Bosque dos Contos',
        milestoneTitle: 'Ponte de Musgo',
        milestoneSubtitle: 'Metade dos Bosques da Manhã',
        landmarkMotif: 'leaf',
      },
      {
        segmentNumber: 3,
        territoryId: 1,
        indexInTerritory: 3,
        startTile: 21,
        endTile: 30,
        name: 'Clareira do Sol',
        milestoneTitle: 'Árvore dos Marcadores',
        milestoneSubtitle: 'Santuário da primeira relíquia',
        landmarkMotif: 'leaf',
      },
      {
        segmentNumber: 4,
        territoryId: 1,
        indexInTerritory: 4,
        startTile: 31,
        endTile: 40,
        name: 'Colina da Manhã',
        milestoneTitle: 'Portal dos Bosques',
        milestoneSubtitle: 'Fim do Território I (40/160)',
        landmarkMotif: 'leaf',
      },
    ],
  },
  {
    id: 2,
    key: 'porto',
    name: 'Porto dos Mapas',
    shortName: 'Porto',
    subtitle: 'Faróis de bronze, cartas náuticas e brisas vindas do horizonte.',
    rangeStart: 41,
    rangeEnd: 80,
    completionTitle: 'Porto dos Mapas Concluído!',
    completionDescription:
      'Você navegou pelas 40 casas do Porto dos Mapas e alcançou a metade da Grande Expedição! As Colinas Estelares aguardam.',
    accentHex: '#1f56d6',
    badgeHex: '#1844ad',
    darkHex: '#143582',
    cardBgHex: '#eef4fc',
    borderHex: '#b8cef0',
    pathStrokeHex: '#9bb8e8',
    segments: [
      {
        segmentNumber: 5,
        territoryId: 2,
        indexInTerritory: 1,
        startTile: 41,
        endTile: 50,
        name: 'Cais das Histórias',
        milestoneTitle: 'Farol da Bússola',
        milestoneSubtitle: 'Primeira etapa do Porto dos Mapas',
        landmarkMotif: 'compass',
      },
      {
        segmentNumber: 6,
        territoryId: 2,
        indexInTerritory: 2,
        startTile: 51,
        endTile: 60,
        name: 'Estaleiro de Papel',
        milestoneTitle: 'Cais dos Ventos',
        milestoneSubtitle: 'Metade do Porto dos Mapas',
        landmarkMotif: 'compass',
      },
      {
        segmentNumber: 7,
        territoryId: 2,
        indexInTerritory: 3,
        startTile: 61,
        endTile: 70,
        name: 'Enseada das Cartas',
        milestoneTitle: 'Doca dos Navegadores',
        milestoneSubtitle: 'Rumo ao grande farol costeiro',
        landmarkMotif: 'compass',
      },
      {
        segmentNumber: 8,
        territoryId: 2,
        indexInTerritory: 4,
        startTile: 71,
        endTile: 80,
        name: 'Molhe do Horizonte',
        milestoneTitle: 'Farol do Porto',
        milestoneSubtitle: 'Fim do Território II (80/160)',
        landmarkMotif: 'compass',
      },
    ],
  },
  {
    id: 3,
    key: 'colinas',
    name: 'Colinas Estelares',
    shortName: 'Colinas',
    subtitle: 'Observatórios antigos, constelações desenhadas e ecos de capítulos.',
    rangeStart: 81,
    rangeEnd: 120,
    completionTitle: 'Colinas Estelares Concluído!',
    completionDescription:
      'Você cruzou todas as 40 casas das Colinas Estelares! Os portões floridos dos Jardins Reais e da Grande Biblioteca brilham à frente.',
    accentHex: '#633cb0',
    badgeHex: '#4f2e91',
    darkHex: '#381f6b',
    cardBgHex: '#f4f0fc',
    borderHex: '#cabceb',
    pathStrokeHex: '#b6a3e0',
    segments: [
      {
        segmentNumber: 9,
        territoryId: 3,
        indexInTerritory: 1,
        startTile: 81,
        endTile: 90,
        name: 'Trilha do Crepúsculo',
        milestoneTitle: 'Torre da Luneta',
        milestoneSubtitle: 'Santuário da segunda relíquia',
        landmarkMotif: 'star',
      },
      {
        segmentNumber: 10,
        territoryId: 3,
        indexInTerritory: 2,
        startTile: 91,
        endTile: 100,
        name: 'Planaltos da Tinta',
        milestoneTitle: 'Arco do Centésimo Passo',
        milestoneSubtitle: 'Marco histórico da Casa 100',
        landmarkMotif: 'star',
      },
      {
        segmentNumber: 11,
        territoryId: 3,
        indexInTerritory: 3,
        startTile: 101,
        endTile: 110,
        name: 'Vale das Constelações',
        milestoneTitle: 'Mirante dos Sussurros',
        milestoneSubtitle: 'Subida final pelas colinas iluminadas',
        landmarkMotif: 'star',
      },
      {
        segmentNumber: 12,
        territoryId: 3,
        indexInTerritory: 4,
        startTile: 111,
        endTile: 120,
        name: 'Cume dos Cometas',
        milestoneTitle: 'Portal das Estrelas',
        milestoneSubtitle: 'Fim do Território III (120/160)',
        landmarkMotif: 'star',
      },
    ],
  },
  {
    id: 4,
    key: 'jardins',
    name: 'Jardins Reais e Grande Biblioteca',
    shortName: 'Jardins Reais',
    subtitle: 'Alamedas floridas, arquivos dourados e a cúpula da Grande Biblioteca.',
    rangeStart: 121,
    rangeEnd: 160,
    completionTitle: 'Grande Biblioteca Real Alcançada!',
    completionDescription:
      'Você concluiu toda a Grande Expedição de 160 casas e celebrou sob a cúpula da Grande Biblioteca Real!',
    accentHex: '#b82b20',
    badgeHex: '#9e241b',
    darkHex: '#6b1610',
    cardBgHex: '#fdf3ee',
    borderHex: '#e8c4b0',
    pathStrokeHex: '#dfb399',
    segments: [
      {
        segmentNumber: 13,
        territoryId: 4,
        indexInTerritory: 1,
        startTile: 121,
        endTile: 130,
        name: 'Alameda dos Romances',
        milestoneTitle: 'Estufa das Rimas',
        milestoneSubtitle: 'Entrada dos Jardins Reais',
        landmarkMotif: 'crown',
      },
      {
        segmentNumber: 14,
        territoryId: 4,
        indexInTerritory: 2,
        startTile: 131,
        endTile: 140,
        name: 'Pátio das Estátuas',
        milestoneTitle: 'Galeria dos Cronistas',
        milestoneSubtitle: 'Metade do território real',
        landmarkMotif: 'crown',
      },
      {
        segmentNumber: 15,
        territoryId: 4,
        indexInTerritory: 3,
        startTile: 141,
        endTile: 150,
        name: 'Arquivo Real',
        milestoneTitle: 'Cofre da Cúpula',
        milestoneSubtitle: 'Santuário da terceira relíquia',
        landmarkMotif: 'crown',
      },
      {
        segmentNumber: 16,
        territoryId: 4,
        indexInTerritory: 4,
        startTile: 151,
        endTile: 160,
        name: 'Escadaria Dourada',
        milestoneTitle: 'Grande Biblioteca Real',
        milestoneSubtitle: 'Chegada da Grande Expedição (160/160)',
        landmarkMotif: 'crown',
      },
    ],
  },
];

export const BOARD_SEGMENTS: BoardSegmentDefinition[] = BOARD_TERRITORIES.flatMap(
  (territory) => territory.segments
);

/**
 * 26 Challenge Tile opportunities evenly distributed across all 4 territories (6-7 per territory),
 * reusing the existing 4x4 Bingo card without allowing duplicate rewards.
 */
export const CHALLENGE_TILE_INDICES = [
  // Territory 1: Bosques da Manhã (7)
  3, 8, 14, 19, 24, 33, 38,
  // Territory 2: Porto dos Mapas (6)
  43, 49, 54, 63, 69, 77,
  // Territory 3: Colinas Estelares (6)
  83, 88, 94, 103, 109, 117,
  // Territory 4: Jardins Reais e Grande Biblioteca (7)
  123, 128, 134, 139, 144, 153, 158,
] as const;

export const CHALLENGE_TILE_INDEX_SET = new Set<number>(CHALLENGE_TILE_INDICES);

export const CHALLENGE_TILE_METADATA: Record<
  number,
  { title: string; description: string }
> = {
  // Territory 1 — Bosques da Manhã
  3: {
    title: 'Clareira do Desafio',
    description:
      'Casa de Desafio nos Bosques da Manhã. Pouse após uma sessão para revelar uma carta bônus da sua cartela de Bingo.',
  },
  8: {
    title: 'Altar das Cartas',
    description:
      'Casa de Desafio sob as copas matinais. Revela um desafio opcional do Bingo Literário sem interromper sua leitura.',
  },
  14: {
    title: 'Tronco dos Enigmas',
    description:
      'Casa de Desafio no Bosque dos Contos. Descubra uma carta colecionável vinculada à sua cartela 4×4.',
  },
  19: {
    title: 'Riacho dos Selos',
    description:
      'Casa de Desafio junto à ponte de musgo. Ilumina um objetivo da sua cartela para carimbar quando cumprir.',
  },
  24: {
    title: 'Recanto das Folhas',
    description:
      'Casa de Desafio na Clareira do Sol. Conecte sua leitura diária a um carimbo bônus do Bingo.',
  },
  33: {
    title: 'Pedra das Pistas',
    description:
      'Casa de Desafio na Colina da Manhã. Revela uma carta literária opcional para enriquecer sua expedição.',
  },
  38: {
    title: 'Carvalho dos Desafios',
    description:
      'Última Casa de Desafio antes do Portal dos Bosques. Carimbe uma conquista da cartela 4×4.',
  },

  // Territory 2 — Porto dos Mapas
  43: {
    title: 'Cais dos Enigmas',
    description:
      'Casa de Desafio no Cais das Histórias. Pouse após uma missão para revelar uma carta do Bingo Literário.',
  },
  49: {
    title: 'Farol das Pistas',
    description:
      'Casa de Desafio à vista do Farol da Bússola. Ilumina uma conquista opcional da sua cartela 4×4.',
  },
  54: {
    title: 'Oficina de Cartas',
    description:
      'Casa de Desafio no Estaleiro de Papel. Revela um desafio literário que você pode carimbar quando elegível.',
  },
  63: {
    title: 'Ancoradouro dos Selos',
    description:
      'Casa de Desafio na Enseada das Cartas. Oferece uma carta bônus do Bingo sem gerar recompensas duplicadas.',
  },
  69: {
    title: 'Bússola Secreta',
    description:
      'Casa de Desafio próxima à Doca dos Navegadores. Descubra mais um desafio da sua cartela atual.',
  },
  77: {
    title: 'Mirante do Molhe',
    description:
      'Última Casa de Desafio do Porto dos Mapas antes do grande farol costeiro.',
  },

  // Territory 3 — Colinas Estelares
  83: {
    title: 'Mirante dos Símbolos',
    description:
      'Casa de Desafio na Trilha do Crepúsculo. Conecta sua subida estelar às cartas da cartela de Bingo.',
  },
  88: {
    title: 'Pedra das Constelações',
    description:
      'Casa de Desafio antes da Torre da Luneta. Revela uma carta literária opcional da cartela 4×4.',
  },
  94: {
    title: 'Ponte dos Selos',
    description:
      'Casa de Desafio nos Planaltos da Tinta. Revela uma carta bônus opcional mantendo seu ritmo de leitura.',
  },
  103: {
    title: 'Círculo das Estrelas',
    description:
      'Casa de Desafio no Vale das Constelações. Ilumina um desafio do Bingo Literário para sua expedição.',
  },
  109: {
    title: 'Pátio dos Cometas',
    description:
      'Casa de Desafio próxima ao Mirante dos Sussurros. Carimbe desafios elegíveis da sua cartela 4×4.',
  },
  117: {
    title: 'Altar do Horizonte',
    description:
      'Última Casa de Desafio das Colinas Estelares antes do portal para os Jardins Reais.',
  },

  // Territory 4 — Jardins Reais e Grande Biblioteca
  123: {
    title: 'Alameda do Bingo',
    description:
      'Casa de Desafio na Alameda dos Romances. Um ponto colecionável para revelar cartas da sua aventura.',
  },
  128: {
    title: 'Caramanchão dos Selos',
    description:
      'Casa de Desafio junto à Estufa das Rimas. Revela uma carta opcional do seu Bingo Literário.',
  },
  134: {
    title: 'Fonte dos Desafios',
    description:
      'Casa de Desafio no Pátio das Estátuas. Descubra e carimbe conquistas literárias quando cumprir seus critérios.',
  },
  139: {
    title: 'Claustro das Cartas',
    description:
      'Casa de Desafio na Galeria dos Cronistas. Conecta sua reta final à cartela de Bingo 4×4.',
  },
  144: {
    title: 'Mesa dos Arquivistas',
    description:
      'Casa de Desafio no Arquivo Real. Revela uma carta bônus colecionável sem repetir prêmios já recebidos.',
  },
  153: {
    title: 'Terraço dos Tomos',
    description:
      'Casa de Desafio na Escadaria Dourada. Uma das últimas oportunidades de revelar cartas nesta expedição.',
  },
  158: {
    title: 'Pavilhão dos Desafios',
    description:
      'Última Casa de Desafio antes da Grande Biblioteca Real. Carimbe conquistas marcantes da sua expedição.',
  },
};

/** Canonical relic positions on the 160-tile expedition board (IDs preserved verbatim). */
export const RELIC_TILE_MAP: Record<string, number> = {
  relic_golden_bookmark: 30,
  relic_brass_spyglass: 90,
  relic_dome_key: 150,
};

/** Legacy v1-v5 (40-tile) relic positions kept for non-destructive migration provenance. */
export const LEGACY_RELIC_TILE_MAP: Record<string, number> = {
  relic_golden_bookmark: 10,
  relic_brass_spyglass: 25,
  relic_dome_key: 35,
};

export const RELIC_TILE_INDEX_SET = new Set<number>(Object.values(RELIC_TILE_MAP));

/** End-of-territory gate tiles for the 4 territories of the 160-tile expedition. */
export const TERRITORY_MILESTONES: Record<
  number,
  { territoryId: number; name: string }
> = {
  40: { territoryId: 1, name: 'Bosques da Manhã' },
  80: { territoryId: 2, name: 'Porto dos Mapas' },
  120: { territoryId: 3, name: 'Colinas Estelares' },
  160: { territoryId: 4, name: 'Jardins Reais e Grande Biblioteca' },
};

interface SpecialTileSpec {
  kind: TileKind;
  title: string;
  description: string;
  bonusSteps: number;
  relicUnlockId?: string;
}

/**
 * Balanced special event tiles distributed across all 4 territories.
 * Strictly disjoint from challenge tiles, start (1), territory gates (40, 80, 120), and finish (160).
 */
export const SPECIAL_EVENT_TILE_SPECS: Record<number, SpecialTileSpec> = {
  // Territory 1 — Bosques da Manhã
  6: {
    kind: 'fountain',
    title: 'Fonte da Clareza',
    description: 'Um gole de silêncio literário impulsiona você +1 casa adiante.',
    bonusSteps: 1,
  },
  16: {
    kind: 'tavern',
    title: 'Estalagem do Chá',
    description: 'Pausa reconfortante sob as árvores. Receba +1 casa de fôlego.',
    bonusSteps: 1,
  },
  30: {
    kind: 'chest',
    title: 'Baú do Marcador Dourado',
    description: 'Você encontrou uma relíquia esquecida nos bosques! Ganhe +1 casa extra.',
    bonusSteps: 1,
    relicUnlockId: 'relic_golden_bookmark',
  },

  // Territory 2 — Porto dos Mapas
  46: {
    kind: 'portal',
    title: 'Atalho dos Mapas',
    description: 'Um corredor secreto entre cartas náuticas leva você +2 casas adiante!',
    bonusSteps: 2,
  },
  58: {
    kind: 'fountain',
    title: 'Fonte da Brisa Marinha',
    description: 'A brisa do cais renova o ritmo da leitura: avance +1 casa extra.',
    bonusSteps: 1,
  },
  72: {
    kind: 'tavern',
    title: 'Taverna do Faroleiro',
    description: 'Histórias à luz de lamparina impulsionam sua jornada +1 casa adiante.',
    bonusSteps: 1,
  },

  // Territory 3 — Colinas Estelares
  90: {
    kind: 'observatory',
    title: 'Observatório Estelar',
    description: 'A luneta revela o horizonte da história: +1 casa e relíquia desbloqueada.',
    bonusSteps: 1,
    relicUnlockId: 'relic_brass_spyglass',
  },
  100: {
    kind: 'chest',
    title: 'Baú do Centésimo Marco',
    description: 'Um selo luminoso celebra sua passagem pela casa 100! Avance +1 casa extra.',
    bonusSteps: 1,
  },
  113: {
    kind: 'portal',
    title: 'Ponte dos Sussurros',
    description: 'Ventos de fantasia sopram pelas colinas: avance +2 casas extras!',
    bonusSteps: 2,
  },

  // Territory 4 — Jardins Reais e Grande Biblioteca
  126: {
    kind: 'fountain',
    title: 'Fonte dos Jardins Reais',
    description: 'Águas cristalinas entre roseiras trazem inspiração: +1 casa adiante.',
    bonusSteps: 1,
  },
  137: {
    kind: 'tavern',
    title: 'Salão do Chá Real',
    description: 'Uma pausa acolhedora no pátio real garante +1 casa extra de fôlego.',
    bonusSteps: 1,
  },
  150: {
    kind: 'chest',
    title: 'Arquivo Secreto da Cúpula',
    description: 'Você desvendou o cofre antigo! +1 casa extra e a Chave da Cúpula.',
    bonusSteps: 1,
    relicUnlockId: 'relic_dome_key',
  },
};

export const SPECIAL_EVENT_TILE_INDICES: number[] = Object.keys(
  SPECIAL_EVENT_TILE_SPECS
)
  .map(Number)
  .sort((a, b) => a - b);

const TERRITORY_NORMAL_TITLES: Record<number, string[]> = {
  1: [
    'Bosque das Folhas',
    'Clareira dos Contos',
    'Trilha do Orvalho',
    'Vale dos Capítulos',
    'Caminho da Pena',
    'Ponte das Raízes',
    'Recanto do Musgo',
    'Colina da Manhã',
  ],
  2: [
    'Cais de Papel',
    'Rota da Bússola',
    'Avenida dos Faróis',
    'Píer dos Romances',
    'Vela do Horizonte',
    'Doca das Crônicas',
    'Beco dos Cartógrafos',
    'Maré das Páginas',
  ],
  3: [
    'Colina da Tinta',
    'Mirante de Papel',
    'Sendero das Estrelas',
    'Serra dos Romances',
    'Terraço do Crepúsculo',
    'Passagem Lunar',
    'Cume das Narrativas',
    'Observatório Antigo',
  ],
  4: [
    'Jardim das Rimas',
    'Alameda Dourada',
    'Pátio das Lombadas',
    'Galeria dos Versos',
    'Pérgola dos Autores',
    'Salão das Crônicas',
    'Escadaria de Mármore',
    'Átrio da Biblioteca',
  ],
};

export function getTerritoryForTile(tileIndex: number): BoardTerritoryDefinition {
  const clamped = Math.min(EXPEDITION_BOARD_LENGTH, Math.max(1, Math.round(tileIndex)));
  return (
    BOARD_TERRITORIES.find(
      (t) => clamped >= t.rangeStart && clamped <= t.rangeEnd
    ) || BOARD_TERRITORIES[0]
  );
}

export function getSegmentForTile(tileIndex: number): BoardSegmentDefinition {
  const clamped = Math.min(EXPEDITION_BOARD_LENGTH, Math.max(1, Math.round(tileIndex)));
  return (
    BOARD_SEGMENTS.find(
      (s) => clamped >= s.startTile && clamped <= s.endTile
    ) || BOARD_SEGMENTS[0]
  );
}

export function isSegmentMilestoneTile(tileIndex: number): boolean {
  return tileIndex >= SEGMENT_LENGTH && tileIndex <= EXPEDITION_BOARD_LENGTH && tileIndex % SEGMENT_LENGTH === 0;
}

export function isTerritoryGateTile(tileIndex: number): boolean {
  return tileIndex === 40 || tileIndex === 80 || tileIndex === 120;
}

export function isRelicTile(tileIndex: number): boolean {
  return RELIC_TILE_INDEX_SET.has(tileIndex);
}

export function getExpeditionProgressPercent(tileIndex: number): number {
  const clamped = Math.min(EXPEDITION_BOARD_LENGTH, Math.max(1, Math.round(tileIndex)));
  return Math.round(((clamped - 1) / (EXPEDITION_BOARD_LENGTH - 1)) * 100);
}

export function getTerritoryProgressInCurrent(tileIndex: number): {
  territory: BoardTerritoryDefinition;
  stepInTerritory: number;
  territoryLength: number;
  percent: number;
} {
  const territory = getTerritoryForTile(tileIndex);
  const clamped = Math.min(territory.rangeEnd, Math.max(territory.rangeStart, Math.round(tileIndex)));
  const stepInTerritory = clamped - territory.rangeStart + 1;
  return {
    territory,
    stepInTerritory,
    territoryLength: TERRITORY_LENGTH,
    percent: Math.round((stepInTerritory / TERRITORY_LENGTH) * 100),
  };
}

export const BOARD_TILES: BoardTile[] = Array.from(
  { length: EXPEDITION_BOARD_LENGTH },
  (_, idx) => {
    const index = idx + 1;
    const territory = getTerritoryForTile(index);
    const segment = getSegmentForTile(index);
    const isMilestone = isSegmentMilestoneTile(index);
    const isGate = isTerritoryGateTile(index);

    if (index === 1) {
      return {
        index,
        kind: 'start',
        title: 'Portão da Aventura',
        description:
          'O ponto de partida da Grande Expedição de 160 casas, onde cada página abre um novo caminho.',
        bonusSteps: 0,
        territoryId: territory.id,
        segmentNumber: segment.segmentNumber,
        isSegmentMilestone: false,
        isTerritoryGate: false,
      };
    }

    if (index === EXPEDITION_BOARD_LENGTH) {
      return {
        index,
        kind: 'finish',
        title: 'Grande Biblioteca Real',
        description:
          'Você completou todas as 160 casas da Grande Expedição e celebrou sob a cúpula dourada!',
        bonusSteps: 0,
        territoryId: territory.id,
        segmentNumber: segment.segmentNumber,
        isSegmentMilestone: true,
        isTerritoryGate: true,
      };
    }

    const specialSpec = SPECIAL_EVENT_TILE_SPECS[index];
    if (specialSpec) {
      return {
        index,
        kind: specialSpec.kind,
        title: specialSpec.title,
        description: specialSpec.description,
        bonusSteps: specialSpec.bonusSteps,
        relicUnlockId: specialSpec.relicUnlockId,
        territoryId: territory.id,
        segmentNumber: segment.segmentNumber,
        isSegmentMilestone: isMilestone,
        isTerritoryGate: isGate,
      };
    }

    const challengeMeta = CHALLENGE_TILE_METADATA[index];
    if (challengeMeta) {
      return {
        index,
        kind: 'challenge',
        title: challengeMeta.title,
        description: challengeMeta.description,
        bonusSteps: 0,
        territoryId: territory.id,
        segmentNumber: segment.segmentNumber,
        isSegmentMilestone: false,
        isTerritoryGate: false,
      };
    }

    if (isGate) {
      return {
        index,
        kind: 'normal',
        title: segment.milestoneTitle,
        description: `${territory.completionDescription}`,
        bonusSteps: 0,
        territoryId: territory.id,
        segmentNumber: segment.segmentNumber,
        isSegmentMilestone: true,
        isTerritoryGate: true,
      };
    }

    if (isMilestone) {
      return {
        index,
        kind: 'normal',
        title: segment.milestoneTitle,
        description: `Marco do trecho "${segment.name}" em ${territory.name}. ${segment.milestoneSubtitle}.`,
        bonusSteps: 0,
        territoryId: territory.id,
        segmentNumber: segment.segmentNumber,
        isSegmentMilestone: true,
        isTerritoryGate: false,
      };
    }

    const titles = TERRITORY_NORMAL_TITLES[territory.id] || TERRITORY_NORMAL_TITLES[1];
    return {
      index,
      kind: 'normal',
      title: titles[(index - 1) % titles.length],
      description: `Trilha de leitura em ${territory.name} · ${segment.name}.`,
      bonusSteps: 0,
      territoryId: territory.id,
      segmentNumber: segment.segmentNumber,
      isSegmentMilestone: false,
      isTerritoryGate: false,
    };
  }
);

export const BOARD_TILE_BY_INDEX = new Map<number, BoardTile>(
  BOARD_TILES.map((tile) => [tile.index, tile])
);

export function getBoardTileByIndex(tileIndex: number): BoardTile | undefined {
  return BOARD_TILE_BY_INDEX.get(tileIndex);
}

/**
 * Optional "Baús de Desafio" placed BETWEEN segments along the 160-tile
 * Grande Expedição trail. They NEVER count as board tiles, NEVER alter
 * tile numbering (1..160), and NEVER block progression.
 */
export interface BoardChallengeChestDefinition {
  id:
    | 'chest_bosques_1'
    | 'chest_bosques_2'
    | 'chest_porto_1'
    | 'chest_porto_2'
    | 'chest_colinas_1'
    | 'chest_colinas_2'
    | 'chest_jardins_1'
    | 'chest_jardins_2';
  territoryId: number; // 1..4
  /** Segment number immediately preceding this chest on the map (1..15) */
  afterSegmentNumber: number;
  /** Minimum board tile the player must reach or pass to unlock clicking this chest */
  afterTile: number;
  name: string;
  subtitle: string;
  /** Minimum valid non-demo single reading session duration in minutes (always >= 25 min) */
  minSessionMinutes: number;
  /** Extra Reading Coins credited once upon completing the challenge */
  rewardCoins: number;
}

export const BOARD_CHALLENGE_CHESTS: readonly BoardChallengeChestDefinition[] = [
  {
    id: 'chest_bosques_1',
    territoryId: 1,
    afterSegmentNumber: 1,
    afterTile: 10,
    name: 'Baú do Orvalho',
    subtitle: 'Entre o Portão das Folhas e o Bosque dos Contos',
    minSessionMinutes: 25,
    rewardCoins: 20,
  },
  {
    id: 'chest_bosques_2',
    territoryId: 1,
    afterSegmentNumber: 3,
    afterTile: 30,
    name: 'Baú da Clareira Dourada',
    subtitle: 'Entre a Clareira do Sol e a Colina da Manhã',
    minSessionMinutes: 25,
    rewardCoins: 25,
  },
  {
    id: 'chest_porto_1',
    territoryId: 2,
    afterSegmentNumber: 5,
    afterTile: 50,
    name: 'Baú da Bússola de Bronze',
    subtitle: 'Entre o Cais das Histórias e o Estaleiro de Papel',
    minSessionMinutes: 25,
    rewardCoins: 25,
  },
  {
    id: 'chest_porto_2',
    territoryId: 2,
    afterSegmentNumber: 7,
    afterTile: 70,
    name: 'Baú das Cartas Náuticas',
    subtitle: 'Entre a Enseada das Cartas e o Molhe do Horizonte',
    minSessionMinutes: 30,
    rewardCoins: 30,
  },
  {
    id: 'chest_colinas_1',
    territoryId: 3,
    afterSegmentNumber: 9,
    afterTile: 90,
    name: 'Baú da Luneta Estelar',
    subtitle: 'Entre a Trilha do Crepúsculo e os Planaltos da Tinta',
    minSessionMinutes: 25,
    rewardCoins: 25,
  },
  {
    id: 'chest_colinas_2',
    territoryId: 3,
    afterSegmentNumber: 11,
    afterTile: 110,
    name: 'Baú dos Sussurros',
    subtitle: 'Entre o Vale das Constelações e o Cume dos Cometas',
    minSessionMinutes: 30,
    rewardCoins: 30,
  },
  {
    id: 'chest_jardins_1',
    territoryId: 4,
    afterSegmentNumber: 13,
    afterTile: 130,
    name: 'Baú das Rimas Reais',
    subtitle: 'Entre a Alameda dos Romances e o Pátio das Estátuas',
    minSessionMinutes: 25,
    rewardCoins: 30,
  },
  {
    id: 'chest_jardins_2',
    territoryId: 4,
    afterSegmentNumber: 15,
    afterTile: 150,
    name: 'Baú da Cúpula Dourada',
    subtitle: 'Entre o Arquivo Real e a Escadaria Dourada',
    minSessionMinutes: 35,
    rewardCoins: 40,
  },
] as const;

export const BOARD_CHALLENGE_CHEST_BY_ID = new Map<
  string,
  BoardChallengeChestDefinition
>(BOARD_CHALLENGE_CHESTS.map((chest) => [chest.id, chest]));

export const BOARD_CHALLENGE_CHEST_BY_SEGMENT = new Map<
  number,
  BoardChallengeChestDefinition
>(BOARD_CHALLENGE_CHESTS.map((chest) => [chest.afterSegmentNumber, chest]));

export function getChallengeChestById(
  chestId: string
): BoardChallengeChestDefinition | undefined {
  return BOARD_CHALLENGE_CHEST_BY_ID.get(chestId);
}

export function getChallengeChestAfterSegment(
  segmentNumber: number
): BoardChallengeChestDefinition | undefined {
  return BOARD_CHALLENGE_CHEST_BY_SEGMENT.get(segmentNumber);
}

